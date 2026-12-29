import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  DEFAULT_MUNSHI_JOBS,
  canMunshiJobAutoRun,
  createAuditEntry,
  isDuplicateRoadUpdate,
  nextMunshiJobRunPkt,
  transitionApproval,
  validatePublicRoadConditions,
  type MunshiApprovalItem,
  type PublicRoadConditions
} from '../munshi/foundation';

const NOW = new Date('2026-12-29T03:00:00.000Z'); // 08:00 PKT

function validRoad(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    road: 'M-3',
    section: 'Lahore – Faisalabad',
    direction: 'both',
    status: 'closed',
    reason: 'fog',
    heavyVehicleRestriction: 'All traffic stopped',
    freightImpact: 'Departure delay likely',
    sourceName: 'NHMP Travel Advisory',
    sourceUrl: 'https://nhmp.gov.pk/travel-advisory',
    officialAt: '2026-12-29T02:30:00.000Z',
    lastVerifiedAt: '2026-12-29T02:45:00.000Z',
    expiresAt: '2026-12-29T04:00:00.000Z',
    jobRunId: 'run_1',
    ...overrides
  };
}

describe('Munshi Phase 1 foundation', () => {
  it('ships default jobs paused/foundation with PKT schedules and permissions', () => {
    expect(DEFAULT_MUNSHI_JOBS.map((j) => j.id)).toEqual([
      'job_road_conditions',
      'job_morning_briefing',
      'job_evening_closing',
      'job_party_followup',
      'job_document_watch',
      'job_backhaul_matcher',
      'job_rate_khata_guardian',
      'job_growth_drafts',
      'job_website_watchdog',
      'job_feedback_summary'
    ]);
    const road = DEFAULT_MUNSHI_JOBS[0];
    expect(road.schedulePkt).toEqual(['07:00', '11:00', '19:00']);
    // Phase 2A road runner + Phase 4 in-app daily-work generation are
    // runner-ready, but every job stays disabled until the owner enables it.
    expect(road.runnerReady).toBe(true);
    expect(road.status).toBe('paused');
    expect(road.descriptionEn).toContain('Workload Identity');
    expect(DEFAULT_MUNSHI_JOBS.every((j) => j.runnerReady)).toBe(true);
    expect(DEFAULT_MUNSHI_JOBS.every((j) => !j.enabled)).toBe(true);
    expect(DEFAULT_MUNSHI_JOBS.find((j) => j.id === 'job_party_followup')?.permission).toBe('yellow');
  });

  it('only green + enabled + runner-ready jobs may auto-run', () => {
    const road = DEFAULT_MUNSHI_JOBS[0];
    expect(canMunshiJobAutoRun(road)).toBe(false);
    expect(canMunshiJobAutoRun({ ...road, enabled: true })).toBe(true);
    expect(canMunshiJobAutoRun({ ...road, enabled: true, runnerReady: true })).toBe(true);
    expect(canMunshiJobAutoRun({ ...road, enabled: true, runnerReady: true, permission: 'yellow' })).toBe(false);
    expect(canMunshiJobAutoRun({ ...road, enabled: true, runnerReady: true, permission: 'red' })).toBe(false);
  });

  it('computes next PKT run across midnight', () => {
    // 08:00 PKT -> next road check 11:00 PKT = 06:00 UTC
    expect(nextMunshiJobRunPkt(['07:00', '11:00', '19:00'], NOW)).toBe('2026-12-29T06:00:00.000Z');
    // 20:00 PKT -> tomorrow 07:00 PKT = 02:00 UTC next day
    expect(nextMunshiJobRunPkt(['07:00'], new Date('2026-12-29T15:00:00.000Z'))).toBe('2026-12-30T02:00:00.000Z');
    expect(nextMunshiJobRunPkt([], NOW)).toBeNull();
  });

  it('approval transitions are safe and terminal', () => {
    const item: MunshiApprovalItem = {
      id: 'ap_1', kind: 'customer_followup', title: 'Draft', body: 'Salam',
      status: 'pending', createdAt: NOW.toISOString(), updatedAt: NOW.toISOString()
    };
    const edited = transitionApproval(item, 'edit', 'Salam, load ready hai?', NOW.toISOString());
    expect(edited.ok).toBe(true);
    expect(edited.item.status).toBe('pending');
    expect(edited.item.body).toContain('load ready');
    expect(transitionApproval(item, 'edit', '  ').ok).toBe(false);
    const approved = transitionApproval(edited.item, 'approve', undefined, NOW.toISOString());
    expect(approved.item.status).toBe('approved');
    expect(transitionApproval(approved.item, 'reject').ok).toBe(false);
    expect(transitionApproval(item, 'reject').item.status).toBe('rejected');
  });

  it('audit entries are created with capped detail', () => {
    const entry = createAuditEntry(
      { actor: 'owner', action: 'approval_approve', relatedId: 'ap_1', result: 'ok', detail: 'x'.repeat(900) },
      'audit_1',
      NOW.toISOString()
    );
    expect(entry.id).toBe('audit_1');
    expect(entry.detail.length).toBe(500);
    expect(entry.createdAt).toBe(NOW.toISOString());
  });

  it('public road schema accepts valid official update and flags stale active closure', () => {
    const fresh = validatePublicRoadConditions(validRoad(), NOW);
    expect(fresh.ok).toBe(true);
    expect(fresh.stale).toBe(false);
    // Verified 2h ago during active closure -> stale even before expiry
    const old = validatePublicRoadConditions(validRoad({
      lastVerifiedAt: '2026-12-29T01:00:00.000Z',
      expiresAt: '2026-12-29T06:00:00.000Z'
    }), NOW);
    expect(old.ok).toBe(true);
    expect(old.stale).toBe(true);
  });

  it('public road schema rejects private fields, missing source and invalid values', () => {
    const withPrivate = validatePublicRoadConditions(validRoad({ partyPhone: '0300', khataBalance: 5 }), NOW);
    expect(withPrivate.ok).toBe(false);
    expect(withPrivate.errors.join(' ')).toContain('partyPhone');
    expect(validatePublicRoadConditions(validRoad({ sourceUrl: '' }), NOW).ok).toBe(false);
    expect(validatePublicRoadConditions(validRoad({ sourceUrl: 'http://example.com' }), NOW).ok).toBe(false);
    expect(validatePublicRoadConditions(validRoad({ status: 'live' }), NOW).ok).toBe(false);
    expect(validatePublicRoadConditions(validRoad({ expiresAt: '2026-12-29T02:00:00.000Z' }), NOW).ok).toBe(false);
    expect(validatePublicRoadConditions(null, NOW).ok).toBe(false);
  });

  it('duplicate road updates are detected on core fields', () => {
    const a = validatePublicRoadConditions(validRoad(), NOW).value as PublicRoadConditions;
    const b = validatePublicRoadConditions(validRoad({ jobRunId: 'run_2', lastVerifiedAt: '2026-12-29T02:50:00.000Z' }), NOW).value as PublicRoadConditions;
    expect(isDuplicateRoadUpdate(a, b)).toBe(true);
    expect(isDuplicateRoadUpdate(a, { ...b, status: 'open' })).toBe(false);
    expect(isDuplicateRoadUpdate(null, b)).toBe(false);
  });

  it('firestore rules expose only publicRoadConditions/current get, owner write, creatorMunshi private', () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
    expect(rules).toContain('match /creatorMunshi/{document=**}');
    expect(rules).toContain('match /publicRoadConditions/current');
    expect(rules).toContain('allow get: if true;');
    expect(rules).toContain('allow list: if false;');
    expect(rules).toContain('allow create, update: if isOwner() && isValidPublicRoadConditions();');
    expect(rules).not.toMatch(/match \/publicRoadConditions\/current \{[^}]*allow (read|write): if true;/);
    expect(rules).toContain("'road', 'section', 'direction', 'status', 'reason'");
  });
});
