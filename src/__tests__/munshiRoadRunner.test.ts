import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  buildApprovalDraft,
  decideReportedFallback,
  decideRoadUpdate,
  decodeFirestoreFields,
  encodeFirestoreFields,
  fetchNhmpFeed,
  fetchWithRetry,
  mapAdvisoryStatus,
  parseNewsRss,
  resolveRunnerAuth,
  runRoadJob,
  summariseGeoContext,
  summariseMetarContext,
  type FetchFn,
  type FirestoreClient,
  type NhmpAdvisory
} from '../../scripts/munshi-road-runner';
import { validatePublicRoadConditions } from '../munshi/foundation';

const NOW = new Date('2026-12-29T02:00:00.000Z'); // 07:00 PKT

function advisory(overrides: Partial<NhmpAdvisory> = {}): NhmpAdvisory {
  return {
    id: 2590,
    title: 'Road closed on M-4',
    category: 'fog',
    severity: 'critical',
    route_name: 'M-4',
    carriageway: 'both',
    start_km: 238,
    end_km: 290,
    start_landmark: 'Kamalpur Interchange, Faisalabad',
    end_landmark: 'Ending Point of M-4, Chak Shorimaneka',
    closure_type: 'full',
    closed_vehicles: ['ltv', 'htv', 'psv'],
    road_status: 'closed',
    visibility_meters: 35,
    speed_limit_kmh: 0,
    message: 'M-4 is closed to all traffic due to dense fog.',
    published_at: '2026-12-29T01:30:00.000Z',
    expires_at: '2026-12-29T05:30:00.000Z',
    resolved_at: null,
    carriageway_closed: true,
    reason_label: 'Dense fog',
    alternate_route: 'No alternate route',
    ...overrides
  };
}

function feed(data: NhmpAdvisory[], nextCursor: string | null = null) {
  return [{ status: 'success', data, pagination: { next_cursor: nextCursor } }];
}

function mockFirestore(initial: Record<string, Record<string, unknown>> = {}) {
  const docs = new Map(Object.entries(initial));
  const writes: Array<{ path: string; data: Record<string, unknown> }> = [];
  const client: FirestoreClient = {
    getDoc: async (p) => docs.get(p) ?? null,
    patchDoc: async (p, data) => {
      writes.push({ path: p, data });
      docs.set(p, { ...(docs.get(p) || {}), ...data });
    }
  };
  return { client, docs, writes };
}

function mockFetch(routes: Record<string, { status?: number; text: string }>): FetchFn {
  return async (url) => {
    for (const [needle, reply] of Object.entries(routes)) {
      if (url.includes(needle)) {
        const status = reply.status ?? 200;
        return { ok: status >= 200 && status < 300, status, text: reply.text, contentType: 'application/json' };
      }
    }
    return { ok: false, status: 404, text: 'not found', contentType: 'text/plain' };
  };
}

const contextRoutes = {
  'metar.vatsim.net': { text: 'OPFA 290150Z 00000KT 0050 FG 08/08 Q1015\nOPLA 290150Z 00000KT 9999 10/05 Q1015' },
  'geo.tv': { text: '<rss><channel><title>Geo News</title><item><title>Motorway closed due to fog</title></item></channel></rss>' }
};

describe('Munshi road runner parser (Phase 2A)', () => {
  it('maps NHMP statuses deterministically, HTV restriction included', () => {
    expect(mapAdvisoryStatus(advisory())).toBe('closed');
    expect(mapAdvisoryStatus(advisory({ road_status: 'partial', closure_type: 'lane_1', carriageway_closed: false, closed_vehicles: ['htv'] }))).toBe('heavy_vehicles_restricted');
    expect(mapAdvisoryStatus(advisory({ road_status: 'partial', closure_type: 'lane_1', carriageway_closed: false, closed_vehicles: [] }))).toBe('partially_open');
    expect(mapAdvisoryStatus(advisory({ road_status: 'open', closure_type: null, carriageway_closed: false }))).toBe('open');
    expect(mapAdvisoryStatus(advisory({ road_status: 'weird', closure_type: null, carriageway_closed: false }))).toBeNull();
  });

  it('publishes M-3/M-4 priority headline with source, times and expiry', () => {
    const decision = decideRoadUpdate(
      feed([
        advisory({ id: 1, route_name: 'N-5', road_status: 'closed' }),
        advisory({ id: 2, route_name: 'M-4', road_status: 'open', closure_type: null, carriageway_closed: false, closed_vehicles: [], visibility_meters: 500 }),
        advisory({ id: 3, route_name: 'M-3', road_status: 'partial', closure_type: 'lane_1', carriageway_closed: false, closed_vehicles: ['htv'] })
      ]),
      NOW,
      'run_1'
    );
    expect(decision.kind).toBe('publish');
    if (decision.kind !== 'publish') return;
    expect(decision.value.road).toBe('M-3');
    expect(decision.value.status).toBe('heavy_vehicles_restricted');
    expect(decision.value.sourceUrl).toBe('https://nhmp.gov.pk/travel-advisory');
    expect(decision.value.lastVerifiedAt).toBe(NOW.toISOString());
    expect(decision.value.officialAt).toBe('2026-12-29T01:30:00.000Z');
    expect(validatePublicRoadConditions(decision.value, NOW).ok).toBe(true);
  });

  it('no priority advisory in a complete feed publishes open, expired/resolved ignored', () => {
    const decision = decideRoadUpdate(
      feed([
        advisory({ route_name: 'M-14' }),
        advisory({ route_name: 'M-3', resolved_at: '2026-12-29T01:00:00.000Z' }),
        advisory({ route_name: 'M-4', expires_at: '2026-12-29T01:00:00.000Z' })
      ]),
      NOW,
      'run_2'
    );
    expect(decision.kind).toBe('publish');
    if (decision.kind === 'publish') {
      expect(decision.value.status).toBe('open');
      expect(decision.advisoryCount).toBe(0);
    }
  });

  it('uncertain on malformed, conflicting or incomplete feed — never guesses', () => {
    expect(decideRoadUpdate(feed([advisory({ road_status: '???', closure_type: null, carriageway_closed: false })]), NOW, 'r').kind).toBe('uncertain');
    expect(decideRoadUpdate(feed([advisory({ published_at: 'not-a-date' })]), NOW, 'r').kind).toBe('uncertain');
    expect(
      decideRoadUpdate(
        feed([
          advisory({ id: 1 }),
          advisory({ id: 2, road_status: 'open', closure_type: null, carriageway_closed: false, closed_vehicles: [] })
        ]),
        NOW,
        'r'
      ).kind
    ).toBe('uncertain');
    expect(decideRoadUpdate(feed([advisory()], 'more-pages'), NOW, 'r').kind).toBe('uncertain');
    expect(decideRoadUpdate([{ status: 'error' }], NOW, 'r').kind).toBe('uncertain');
    expect(decideRoadUpdate([], NOW, 'r').kind).toBe('uncertain');
  });

  it('METAR and Geo are labelled context only', () => {
    expect(summariseMetarContext(contextRoutes['metar.vatsim.net'].text)).toContain('not official closure');
    expect(summariseMetarContext(contextRoutes['metar.vatsim.net'].text)).toContain('OPFA visibility 50 m');
    expect(summariseGeoContext(contextRoutes['geo.tv'].text)).toContain('not official closure');
    expect(summariseGeoContext('<rss></rss>')).toContain('no motorway/fog headline');
  });

  it('approval draft is deterministic per day/reason and never auto-publishes', () => {
    const ctx = { metarFogRisk: 'METAR x', geoNews: 'Geo y' };
    const a = buildApprovalDraft(['NHMP blocked'], ctx, NOW, 'run_1');
    const b = buildApprovalDraft(['NHMP blocked'], ctx, NOW, 'run_2');
    expect(a.id).toBe(b.id);
    expect(a.status).toBe('pending');
    expect(a.sourceJobId).toBe('job_road_conditions');
    expect(a.body).toContain('never publishes anything by itself');
  });

  it('Firestore field codec round-trips job-shaped data', () => {
    const data = { id: 'job_road_conditions', enabled: true, schedulePkt: ['07:00'], nested: { a: 1 }, nothing: null };
    expect(decodeFirestoreFields(encodeFirestoreFields(data))).toEqual(data);
  });
});

describe('Munshi road runner fetch + orchestration (mocks, no live network)', () => {
  it('retries 5xx/network with backoff, fails fast on 403', async () => {
    const sleepFn = vi.fn(async () => undefined);
    let calls = 0;
    const flaky: FetchFn = async () => {
      calls += 1;
      if (calls < 3) return { ok: false, status: 503, text: '', contentType: '' };
      return { ok: true, status: 200, text: '{}', contentType: 'application/json' };
    };
    const result = await fetchWithRetry(flaky, 'https://example.test', {}, { sleepFn, baseDelayMs: 10 });
    expect(result.ok).toBe(true);
    expect(calls).toBe(3);
    expect(sleepFn).toHaveBeenCalledTimes(2);

    let forbiddenCalls = 0;
    const forbidden: FetchFn = async () => {
      forbiddenCalls += 1;
      return { ok: false, status: 403, text: 'Access Denied', contentType: 'text/html' };
    };
    expect((await fetchWithRetry(forbidden, 'https://example.test', {}, { sleepFn })).status).toBe(403);
    expect(forbiddenCalls).toBe(1);
  });

  it('non-JSON NHMP gateway reply is a source failure, not data', async () => {
    const fetchFn = mockFetch({ '130.nhmp.gov.pk': { text: '<html><title>Access Denied</title></html>' } });
    await expect(fetchNhmpFeed(fetchFn, 'https://130.nhmp.gov.pk')).rejects.toThrow(/non-JSON/);
  });

  it('publishes, writes job status + audit, and skips duplicate fresh update', async () => {
    const fetchFn = mockFetch({
      ...contextRoutes,
      '130.nhmp.gov.pk': { text: JSON.stringify(feed([advisory()])[0]) }
    });
    const { client, docs, writes } = mockFirestore();
    const first = await runRoadJob({ fetchFn, firestore: client, now: NOW, jobRunId: 'run_a' });
    expect(first.outcome).toBe('published');
    expect(docs.get('publicRoadConditions/current')?.status).toBe('closed');
    expect(docs.get('creatorMunshi/jobs/items/job_road_conditions')?.runnerReady).toBe(true);
    expect(docs.get('creatorMunshi/jobs/items/job_road_conditions')?.status).toBe('ready');
    expect(writes.some((w) => w.path.startsWith('creatorMunshi/audit/items/'))).toBe(true);
    // Public document carries only allowlisted fields.
    expect(validatePublicRoadConditions(docs.get('publicRoadConditions/current'), NOW).ok).toBe(true);

    const publicWrites = writes.filter((w) => w.path === 'publicRoadConditions/current').length;
    const second = await runRoadJob({ fetchFn, firestore: client, now: new Date(NOW.getTime() + 30 * 60 * 1000), jobRunId: 'run_b' });
    expect(second.outcome).toBe('no_change');
    expect(writes.filter((w) => w.path === 'publicRoadConditions/current').length).toBe(publicWrites);
  });

  it('stale duplicate (active closure older than 90 minutes) is refreshed', async () => {
    const fetchFn = mockFetch({
      ...contextRoutes,
      '130.nhmp.gov.pk': { text: JSON.stringify(feed([advisory({ expires_at: '2026-12-29T09:30:00.000Z' })])[0]) }
    });
    const { client, writes } = mockFirestore();
    await runRoadJob({ fetchFn, firestore: client, now: NOW, jobRunId: 'run_a' });
    const later = await runRoadJob({ fetchFn, firestore: client, now: new Date(NOW.getTime() + 2 * 60 * 60 * 1000), jobRunId: 'run_c' });
    expect(later.outcome).toBe('published');
    expect(writes.filter((w) => w.path === 'publicRoadConditions/current')).toHaveLength(2);
  });

  it('source failure leaves public document untouched and creates a draft', async () => {
    const previous = {
      road: 'M-3', section: 'Old section', direction: 'Both directions', status: 'open',
      reason: 'old', heavyVehicleRestriction: '', freightImpact: '',
      sourceName: 'NHMP Travel Advisory', sourceUrl: 'https://nhmp.gov.pk/travel-advisory',
      officialAt: '2026-12-28T02:00:00.000Z', lastVerifiedAt: '2026-12-28T02:00:00.000Z',
      expiresAt: '2026-12-28T08:00:00.000Z', jobRunId: 'old_run'
    };
    const fetchFn = mockFetch({ ...contextRoutes, '130.nhmp.gov.pk': { status: 403, text: '<html>Access Denied</html>' } });
    const { client, docs, writes } = mockFirestore({ 'publicRoadConditions/current': previous });
    const outcome = await runRoadJob({ fetchFn, firestore: client, now: NOW, jobRunId: 'run_fail' });
    expect(outcome.outcome).toBe('source_failure_draft');
    expect(writes.some((w) => w.path === 'publicRoadConditions/current')).toBe(false);
    expect(docs.get('publicRoadConditions/current')).toEqual(previous);
    expect(writes.some((w) => w.path.startsWith('creatorMunshi/approvals/items/approval_road_'))).toBe(true);
    expect(docs.get('creatorMunshi/jobs/items/job_road_conditions')?.status).toBe('error');
  });

  it('uncertain NHMP data creates draft, no public write', async () => {
    const fetchFn = mockFetch({
      ...contextRoutes,
      '130.nhmp.gov.pk': { text: JSON.stringify(feed([advisory({ road_status: '???', closure_type: null, carriageway_closed: false })])[0]) }
    });
    const { client, writes } = mockFirestore();
    const outcome = await runRoadJob({ fetchFn, firestore: client, now: NOW, jobRunId: 'run_unc' });
    expect(outcome.outcome).toBe('uncertain_draft');
    expect(writes.some((w) => w.path === 'publicRoadConditions/current')).toBe(false);
    expect(writes.some((w) => w.path.startsWith('creatorMunshi/approvals/items/'))).toBe(true);
  });

  it('owner-paused job skips publishing entirely', async () => {
    const fetchFn = mockFetch({
      ...contextRoutes,
      '130.nhmp.gov.pk': { text: JSON.stringify(feed([advisory()])[0]) }
    });
    const { client, writes } = mockFirestore({
      'creatorMunshi/jobs/items/job_road_conditions': { id: 'job_road_conditions', enabled: false, status: 'paused' }
    });
    const outcome = await runRoadJob({ fetchFn, firestore: client, now: NOW, jobRunId: 'run_pause' });
    expect(outcome.outcome).toBe('paused');
    expect(writes.some((w) => w.path === 'publicRoadConditions/current')).toBe(false);
  });

  it('dry run writes nothing', async () => {
    const fetchFn = mockFetch({
      ...contextRoutes,
      '130.nhmp.gov.pk': { text: JSON.stringify(feed([advisory()])[0]) }
    });
    const outcome = await runRoadJob({ fetchFn, firestore: null, now: NOW, jobRunId: 'run_dry' });
    expect(outcome.outcome).toBe('dry_run');
    expect(outcome.detail).toContain('would publish M-4 closed');
  });

  it('workflow schedules 07:00/11:00/19:00 PKT and logs in keylessly', () => {
    const root = path.resolve(__dirname, '../..');
    const workflow = fs.readFileSync(path.join(root, '.github/workflows/munshi-road-runner.yml'), 'utf8');
    expect(workflow).toContain("cron: '0 2,6,14 * * *'");
    expect(workflow).not.toContain('FIREBASE_SERVICE_ACCOUNT_JSON');
    expect(workflow).toContain('permissions:\n  contents: read\n  id-token: write');
    const doc = fs.readFileSync(path.join(root, 'docs/munshi-road-runner.md'), 'utf8');
    expect(doc).toContain('Auto-updates are not live yet');
  });
});

// ---------------------------------------------------------------------------
// Reported fallback (Bing News RSS + Geo News RSS corroboration)
// ---------------------------------------------------------------------------

function bingItem(publisher: string, title: string, description: string, pubDate: string, slug: string): string {
  const target = encodeURIComponent(`https://example-news.test/${slug}`);
  return `<item><title>${title}</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=${target}</link><description>${description}</description><pubDate>${pubDate}</pubDate><News:Source>${publisher}</News:Source></item>`;
}

function bingRss(items: string[]): string {
  return `<rss version="2.0"><channel><title>BingNews</title>${items.join('')}</channel></rss>`;
}

function geoRss(title: string, description: string, pubDate: string): string {
  return `<rss version="2.0"><channel><title>Geo News</title><item><title><![CDATA[${title}]]></title><link><![CDATA[https://www.geo.tv/latest/123-m3-fog]]></link><pubDate><![CDATA[${pubDate}]]></pubDate><description><![CDATA[${description}]]></description></item></channel></rss>`;
}

const FRESH_A = 'Tue, 29 Dec 2026 01:30:00 GMT';
const FRESH_B = 'Tue, 29 Dec 2026 01:10:00 GMT';
const STALE = 'Mon, 28 Dec 2026 22:00:00 GMT';
const CLOSED_TITLE = 'NHMP closes M-3 from Lahore to Sheikhupura amid dense fog';
const CLOSED_DESC = 'The National Highways and Motorway Police (NHMP) has closed M-3 from Lahore to Sheikhupura due to dense fog. All other motorways are open for traffic.';

describe('Munshi reported road fallback', () => {
  it('parses Bing publisher + unwrapped URL and Geo items', () => {
    const bing = parseNewsRss(bingRss([bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'm3-closed')]), 'bing');
    expect(bing).toHaveLength(1);
    expect(bing[0].publisher).toBe('Daily Pakistan');
    expect(bing[0].url).toBe('https://example-news.test/m3-closed');
    expect(bing[0].nhmpAttributed).toBe(true);
    const geo = parseNewsRss(geoRss('M-3 closed from Sheikhupura to Lahore, NHMP says', 'Dense fog on the motorway.', FRESH_B), 'geo');
    expect(geo[0].publisher).toBe('Geo News');
    expect(geo[0].url).toContain('geo.tv');
  });

  it('publishes reported only on >=2 fresh distinct publishers agreeing on road+section', () => {
    const items = [
      ...parseNewsRss(bingRss([bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'a')]), 'bing'),
      ...parseNewsRss(geoRss('M-3 closed from Sheikhupura to Lahore amid fog, NHMP says', 'NHMP closed the section. All other motorways are open for traffic.', FRESH_B), 'geo')
    ];
    const decision = decideReportedFallback(items, NOW, 'run_reported');
    expect(decision.kind).toBe('publish');
    if (decision.kind !== 'publish') return;
    expect(decision.value.sourceType).toBe('reported');
    expect(decision.value.road).toBe('M-3');
    expect(decision.value.status).toBe('closed');
    expect(decision.value.headline).toMatch(/Reported \(not official\)/);
    expect(decision.value.headline).toContain('confirm NHMP 130');
    expect(decision.value.reportedSources).toHaveLength(2);
    expect(decision.value.reportedSources?.map((src) => src.name).sort()).toEqual(['Daily Pakistan', 'Geo News']);
    // Expiry = oldest corroborating report + 3h, never longer.
    expect(decision.value.expiresAt).toBe('2026-12-29T04:10:00.000Z');
    expect(decision.value.reason).toContain('not official NHMP status');
    expect(decision.value.reason).toContain('all other motorways were open');
    expect(validatePublicRoadConditions(decision.value, NOW).ok).toBe(true);
  });

  it('disagreement on same road+section publishes nothing', () => {
    const items = [
      ...parseNewsRss(bingRss([
        bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'a'),
        bingItem('Pakistan Observer', 'M-3 reopened from Lahore to Sheikhupura, NHMP says', 'Traffic restored on the section.', FRESH_A, 'b')
      ]), 'bing'),
      ...parseNewsRss(geoRss('M-3 closed from Sheikhupura to Lahore amid fog, NHMP says', 'NHMP closed the section.', FRESH_B), 'geo')
    ];
    const decision = decideReportedFallback(items, NOW, 'run_disagree');
    expect(decision.kind).toBe('uncertain');
    if (decision.kind === 'uncertain') expect(decision.reasons.join(' ')).toContain('disagree');
  });

  it('stale corroboration (>3h) publishes nothing', () => {
    const items = [
      ...parseNewsRss(bingRss([bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, STALE, 'a')]), 'bing'),
      ...parseNewsRss(geoRss('M-3 closed from Sheikhupura to Lahore amid fog, NHMP says', 'NHMP closed the section.', STALE), 'geo')
    ];
    const decision = decideReportedFallback(items, NOW, 'run_stale');
    expect(decision.kind).toBe('uncertain');
    if (decision.kind === 'uncertain') expect(decision.reasons.join(' ')).toContain('stale');
  });

  it('single source, and same publisher twice, publish nothing', () => {
    const single = parseNewsRss(bingRss([bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'a')]), 'bing');
    expect(decideReportedFallback(single, NOW, 'r1').kind).toBe('uncertain');
    const samePublisher = parseNewsRss(bingRss([
      bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'a'),
      bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_B, 'a2')
    ]), 'bing');
    const decision = decideReportedFallback(samePublisher, NOW, 'r2');
    expect(decision.kind).toBe('uncertain');
    if (decision.kind === 'uncertain') expect(decision.reasons.join(' ')).toContain('Single-source');
  });

  it('"all other motorways open" alone never publishes an open status', () => {
    const items = [
      ...parseNewsRss(bingRss([bingItem('Daily Pakistan', 'Fog update: all other motorways open, NHMP says', 'All other motorways are open for traffic.', FRESH_A, 'a')]), 'bing'),
      ...parseNewsRss(geoRss('All other motorways open amid fog', 'All other motorways are open for traffic.', FRESH_B), 'geo')
    ];
    expect(decideReportedFallback(items, NOW, 'r3').kind).toBe('uncertain');
  });

  it('schema rejects private fields and unlabelled/uncorroborated reported updates', () => {
    const items = [
      ...parseNewsRss(bingRss([bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'a')]), 'bing'),
      ...parseNewsRss(geoRss('M-3 closed from Sheikhupura to Lahore amid fog, NHMP says', 'NHMP closed the section.', FRESH_B), 'geo')
    ];
    const decision = decideReportedFallback(items, NOW, 'run_schema');
    if (decision.kind !== 'publish') throw new Error('expected publish');
    const value = decision.value as unknown as Record<string, unknown>;
    expect(validatePublicRoadConditions({ ...value, partyPhone: '0300' }, NOW).ok).toBe(false);
    expect(validatePublicRoadConditions({ ...value, khataBalance: 5 }, NOW).ok).toBe(false);
    expect(validatePublicRoadConditions({
      ...value,
      reportedSources: [{ name: 'Geo News', url: 'https://www.geo.tv/x', publishedAt: '2026-12-29T01:10:00.000Z', partyPhone: '0300' }]
    }, NOW).ok).toBe(false);
    expect(validatePublicRoadConditions({ ...value, headline: 'M-3 closed' }, NOW).ok).toBe(false);
    expect(validatePublicRoadConditions({
      ...value,
      reportedSources: (value.reportedSources as unknown[]).slice(0, 1)
    }, NOW).ok).toBe(false);
    expect(validatePublicRoadConditions({ ...value, expiresAt: '2026-12-29T09:00:00.000Z' }, NOW).ok).toBe(false);
    expect(validatePublicRoadConditions({ ...value, sourceType: 'official' }, NOW).ok).toBe(false);
  });

  it('NHMP 403 + corroborated reports publishes reported; single-source leaves stale + draft', async () => {
    const corroboratedFetch = mockFetch({
      'geo.tv': { text: geoRss('M-3 closed from Sheikhupura to Lahore amid fog, NHMP says', 'NHMP closed the section.', FRESH_B) },
      'metar.vatsim.net': contextRoutes['metar.vatsim.net'],
      'bing.com': { text: bingRss([bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'a')]) },
      '130.nhmp.gov.pk': { status: 403, text: '<html>Access Denied</html>' }
    });
    const first = mockFirestore();
    const outcome = await runRoadJob({ fetchFn: corroboratedFetch, firestore: first.client, now: NOW, jobRunId: 'run_fb' });
    expect(outcome.outcome).toBe('published');
    expect(outcome.headline).toMatch(/Reported \(not official\)/);
    const published = first.docs.get('publicRoadConditions/current');
    expect(published?.sourceType).toBe('reported');
    expect(validatePublicRoadConditions(published, NOW).ok).toBe(true);
    expect(first.docs.get('creatorMunshi/jobs/items/job_road_conditions')?.status).toBe('ready');

    const singleFetch = mockFetch({
      'geo.tv': { text: '<rss><channel><title>Geo News</title></channel></rss>' },
      'metar.vatsim.net': contextRoutes['metar.vatsim.net'],
      'bing.com': { text: bingRss([bingItem('Daily Pakistan', CLOSED_TITLE, CLOSED_DESC, FRESH_A, 'a')]) },
      '130.nhmp.gov.pk': { status: 403, text: '<html>Access Denied</html>' }
    });
    const second = mockFirestore();
    const blocked = await runRoadJob({ fetchFn: singleFetch, firestore: second.client, now: NOW, jobRunId: 'run_fb2' });
    expect(blocked.outcome).toBe('source_failure_draft');
    expect(second.writes.some((w) => w.path === 'publicRoadConditions/current')).toBe(false);
    expect(second.writes.some((w) => w.path.startsWith('creatorMunshi/approvals/items/'))).toBe(true);
    expect(blocked.detail).toContain('Single-source');
  });
});

describe('keyless runner auth (Workload Identity, no JSON key)', () => {
  it('accepts the short-lived WIF access token and defaults the project', () => {
    expect(resolveRunnerAuth({ FIRESTORE_ACCESS_TOKEN: 'tok-123' })).toEqual({
      projectId: 'warraich-goods',
      accessToken: 'tok-123'
    });
    expect(resolveRunnerAuth({ GCP_ACCESS_TOKEN: 'tok-456', FIREBASE_PROJECT_ID: 'other-proj' })).toEqual({
      projectId: 'other-proj',
      accessToken: 'tok-456'
    });
  });

  it('fails safe with setup guidance when no token is present', () => {
    const auth = resolveRunnerAuth({});
    expect('error' in auth && auth.error).toMatch(/Workload Identity Federation/);
    expect('error' in auth && auth.error).toMatch(/GCP_WORKLOAD_IDENTITY_PROVIDER/);
  });

  it('workflow is keyless: OIDC permission, WIF auth, no JSON secret', () => {
    const workflow = fs.readFileSync(
      path.join(process.cwd(), '.github/workflows/munshi-road-runner.yml'),
      'utf8'
    );
    expect(workflow).toContain('id-token: write');
    expect(workflow).toContain('google-github-actions/auth@v2');
    expect(workflow).toContain('vars.GCP_WORKLOAD_IDENTITY_PROVIDER');
    expect(workflow).toContain('vars.GCP_SERVICE_ACCOUNT');
    expect(workflow).not.toContain('FIREBASE_SERVICE_ACCOUNT_JSON');
    expect(workflow).not.toContain('secrets.FIREBASE_SERVICE_ACCOUNT');
  });
});
