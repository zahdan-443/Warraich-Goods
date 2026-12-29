import { describe, expect, it } from 'vitest';
import { DEFAULT_MUNSHI_JOBS, canMunshiJobAutoRun } from '../munshi/foundation';
import {
  GROWTH_CHANNELS, approvalDraftsFromPhase5, buildReleaseNoteDraft,
  buildWeeklyGrowthDrafts, evaluateWatchPage, phase5AuditEntries,
  roadStaleAlert, runWebsiteWatchdog, summarizeFeedback, validateGrowthDraft,
  WATCH_PAGES
} from '../munshi/phase5';

const drafts = buildWeeklyGrowthDrafts({ startDate: '2026-12-29' });
const find = (day: number, channel: string) => drafts.find((d) => d.day === day && d.channel === channel)!;

describe('Phase 5 weekly growth drafts', () => {
  it('builds 7 days x all 8 channels, yellow, never auto-post', () => {
    expect(drafts).toHaveLength(56);
    expect(new Set(drafts.map((d) => d.channel))).toEqual(new Set(GROWTH_CHANNELS));
    expect(drafts.every((d) => d.permission === 'yellow' && d.autoPost === false)).toBe(true);
    expect(find(1, 'facebook').date).toBe('2026-12-29');
    expect(find(7, 'google').date).toBe('2027-01-04');
    expect(find(1, 'facebook').keyword).toContain('Goods Transport in Samundri');
    expect(find(4, 'facebook').keyword).toContain('Return Load');
  });

  it('names pickup cities with exact Urdu spellings, never internal radius wording', () => {
    const all = drafts.map((d) => d.text).join('\n');
    expect(all).toContain('مرید والا');
    expect(all).toContain('کھدر والا');
    expect(all).not.toMatch(/50\s*km|radius of/i);
    expect(all).not.toContain('مریدوالہ');
    expect(drafts.every((d) => validateGrowthDraft(d).length === 0)).toBe(true);
  });

  it('follows hybrid contact strategy', () => {
    expect(find(1, 'facebook').text).toContain('+92 300 5370443');
    expect(find(7, 'threads').text).toContain('+92 300 5370443');
    expect(find(1, 'youtube').text).toContain('warraichgoods.eu.cc');
    expect(find(3, 'facebook').text).not.toContain('5370443');
    expect(find(1, 'instagram').text).not.toContain('5370443');
    expect(find(3, 'tiktok').text).toContain('WhatsApp booking: +92 300 5370443');
    expect(find(3, 'x').text).toContain('WhatsApp button on our website');
    expect(find(3, 'x').text).not.toContain('5370443');
    expect(find(3, 'linkedin').text).toContain('WhatsApp button on our website');
    expect(find(3, 'google').text).toContain('WhatsApp button on our website');
    expect(drafts.map((d) => d.text).join('')).not.toContain('@gmail');
  });

  it('validator rejects radius wording, stray phone, email and Google prices', () => {
    const base = find(3, 'instagram');
    expect(validateGrowthDraft({ ...base, text: 'Samundri + 50 km service' }).join(' ')).toMatch(/radius/);
    expect(validateGrowthDraft({ ...base, text: 'Call 0300 5370443' }).join(' ')).toMatch(/Phone/);
    expect(validateGrowthDraft({ ...base, text: 'mail a@b.com' }).join(' ')).toMatch(/Email/);
    const g = find(3, 'google');
    expect(validateGrowthDraft({ ...g, text: 'Bedford Rs 55,000' }).join(' ')).toMatch(/prices/);
  });
});

describe('Phase 5 website watchdog', () => {
  it('flags http errors, missing keywords and banned wording', () => {
    const home = WATCH_PAGES[0];
    expect(evaluateWatchPage({ page: home, status: 404, body: '' })[0].kind).toBe('http_error');
    expect(evaluateWatchPage({ page: home, status: null, body: '' })[0].kind).toBe('fetch_failed');
    expect(evaluateWatchPage({ page: home, status: 200, body: 'hello' }).map((a) => a.kind))
      .toContain('missing_keyword');
    expect(evaluateWatchPage({ page: home, status: 200, body: 'Warraich Goods Samundri 50 km' })
      .map((a) => a.kind)).toContain('banned_wording');
    expect(evaluateWatchPage({ page: home, status: 200, body: 'Warraich Goods Samundri' })).toEqual([]);
  });

  it('road stale alert: missing/old/expired vs fresh', () => {
    const now = new Date('2026-12-29T12:00:00.000Z');
    expect(roadStaleAlert({ now })?.kind).toBe('road_stale');
    expect(roadStaleAlert({ lastVerifiedAt: '2026-12-27T12:00:00.000Z', now })).not.toBeNull();
    expect(roadStaleAlert({ lastVerifiedAt: '2026-12-29T11:00:00.000Z', expiresAt: '2026-12-29T11:30:00.000Z', now })).not.toBeNull();
    expect(roadStaleAlert({ lastVerifiedAt: '2026-12-29T11:00:00.000Z', expiresAt: '2026-12-29T14:00:00.000Z', now })).toBeNull();
  });

  it('runs with injected fetcher, read-only, timeout-safe', async () => {
    const ok = await runWebsiteWatchdog({
      now: new Date('2026-12-29T12:00:00.000Z'),
      roadLastVerifiedAt: '2026-12-29T11:00:00.000Z', roadExpiresAt: '2026-12-29T14:00:00.000Z',
      fetcher: async (url) => ({
        status: 200,
        text: async () => url.includes('road') || url.includes('sitemap')
          ? 'NHMP 130 motorway-road-conditions-pakistan' : 'Warraich Goods Samundri'
      })
    });
    expect(ok.readOnly).toBe(true);
    expect(ok.pagesChecked).toBe(WATCH_PAGES.length);
    expect(ok.alerts).toEqual([]);

    const down = await runWebsiteWatchdog({
      fetcher: async () => { throw new Error('offline'); }
    });
    expect(down.alerts.filter((a) => a.kind === 'fetch_failed')).toHaveLength(WATCH_PAGES.length);
    expect(down.alerts.some((a) => a.kind === 'road_stale')).toBe(true);
  });
});

describe('Phase 5 feedback + release notes', () => {
  it('summarizes ratings/themes and drafts replies', () => {
    const s = summarizeFeedback([
      { rating: 5, text: 'On time delivery, good driver' },
      { rating: 4, text: 'Good loading, safe' },
      { rating: 2, text: 'Rate was high, kiraya zyada' },
      { text: '   ' }
    ]);
    expect(s.count).toBe(3);
    expect(s.averageRating).toBe(3.7);
    expect(s.positive).toBe(2);
    expect(s.negative).toBe(1);
    expect(s.themes.map((t) => t.theme)).toContain('price / rate');
    expect(s.replyDrafts).toHaveLength(3);
    expect(s.permission).toBe('yellow');
  });

  it('release notes in English + Urdu', () => {
    const r = buildReleaseNoteDraft({ version: '1.3.7', changes: ['Free voice Munshi', 'Road page'] });
    expect(r.en).toContain('Driver Dost 1.3.7');
    expect(r.ur).toContain('ڈرائیور دوست');
    expect(r.permission).toBe('yellow');
  });
});

describe('Phase 5 approval drafts, audit, jobs', () => {
  it('queues only valid drafts as pending yellow items with audit', () => {
    const bad = { ...find(3, 'instagram'), text: '50 km radius' };
    const items = approvalDraftsFromPhase5({
      growth: [find(1, 'facebook'), bad],
      watchdog: { permission: 'green', readOnly: true, checkedAt: '2026-12-29T00:00:00.000Z', pagesChecked: 5,
        alerts: [{ id: 'a1', url: 'https://warraichgoods.eu.cc/', label: 'Homepage', kind: 'http_error', severity: 'high', message: 'Homepage returned HTTP 500.' }] },
      feedback: summarizeFeedback([{ rating: 5, text: 'great' }]),
      releaseNote: buildReleaseNoteDraft({ version: '1.3.7', changes: ['Voice'] }),
      nowIso: '2026-12-29T00:00:00.000Z',
      idFactory: (p) => `${p}_test`
    });
    expect(items).toHaveLength(4);
    expect(items.map((i) => i.kind)).toEqual(['social_post', 'website_change', 'review_reply', 'other']);
    expect(items.every((i) => i.status === 'pending')).toBe(true);
    const audit = phase5AuditEntries(items, '2026-12-29T00:00:00.000Z', (p) => `${p}_test`);
    expect(audit[0].detail).toContain('Nothing was posted');
  });

  it('registers Phase 5 jobs disabled; yellow jobs never auto-run', () => {
    const byId = Object.fromEntries(DEFAULT_MUNSHI_JOBS.map((j) => [j.id, j]));
    for (const id of ['job_growth_drafts', 'job_website_watchdog', 'job_feedback_summary']) {
      expect(byId[id]).toBeTruthy();
      expect(byId[id].enabled).toBe(false);
      expect(byId[id].runnerReady).toBe(true);
    }
    expect(canMunshiJobAutoRun({ ...byId.job_growth_drafts, enabled: true, status: 'ready' })).toBe(false);
    expect(canMunshiJobAutoRun({ ...byId.job_feedback_summary, enabled: true, status: 'ready' })).toBe(false);
  });
});
