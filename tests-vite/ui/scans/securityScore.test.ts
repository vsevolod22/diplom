import { describe, expect, it } from 'vitest';
import { calculateSecurityScore, SECURITY_SCORE_VERSION } from '@/features/security-score';
import { compareDemoIds, compareDemoStatus } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { asOf, checkedAt, completeSecurityScan, dbExpiry, publicationDeadline } from './securityScoreFixture';

const zeroSeverities = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 };

describe('calculateSecurityScore', () => {
  it('caps the subtotal after both HIGH and root deductions', () => {
    const status = completeSecurityScan({ vulnerabilities: 2, root: true });
    const result = calculateSecurityScore(status, {
      asOf,
      vulnerabilitySeverityCounts: {
        CRITICAL: 0,
        HIGH: 1,
        MEDIUM: 1,
        LOW: 0,
        UNKNOWN: 0,
      },
    });

    expect(result).toMatchObject({ state: 'scored', subtotal: 72, score: 69 });
  });

  it('only gives 100 for current checked zeroes and a positive SBOM across all four checks', () => {
    const status = completeSecurityScan();
    const result = calculateSecurityScore(status, { asOf });
    expect(result).toMatchObject({
      version: SECURITY_SCORE_VERSION,
      state: 'scored',
      score: 100,
      subtotal: 100,
      refreshAt: publicationDeadline,
      limits: [],
    });
    expect(result.checks.map(({ count, weight, points }) => [count, weight, points])).toEqual([
      [0, 45, 45],
      [0, 25, 25],
      [0, 20, 20],
      [3, 10, 10],
    ]);

    const sbom = status.perCheck!.sbom!;
    const moreComponents = {
      ...status,
      perCheck: { ...status.perCheck, sbom: { ...sbom, componentCount: 900 } },
    };
    expect(calculateSecurityScore(moreComponents, { asOf }).score).toBe(100);
    const emptySbom = { ...status, perCheck: { ...status.perCheck, sbom: { ...sbom, componentCount: 0 } } };
    expect(calculateSecurityScore(emptySbom, { asOf }).score).toBe(90);
  });

  it.each([
    ['completed', 'scored', 100],
    ['partial', 'scored', 69],
    ['queued', 'pending', null],
    ['running', 'pending', null],
    ['cancelling', 'pending', null],
    ['failed', 'unavailable', null],
    ['cancelled', 'unavailable', null],
  ] satisfies [ScanStatus['state'], string, number | null][])(
    'handles lifecycle %s even with otherwise perfect results',
    (state, resultState, score) => {
      expect(calculateSecurityScore({ ...completeSecurityScan(), state }, { asOf })).toMatchObject({
        state: resultState,
        score,
      });
    },
  );

  it.each(['failed', 'unsupported', 'not_authorized', 'skipped'] as const)(
    'does not treat a %s zero as a checked zero',
    (outcome) => {
      const status = completeSecurityScan();
      const secret = { ...status.perCheck!.secret!, outcome, findingCount: 0 };
      const result = calculateSecurityScore(
        { ...status, perCheck: { ...status.perCheck, secret } },
        { asOf },
      );
      expect(result.score).toBe(75);
      expect(result.checks[1]).toMatchObject({ outcome, count: null, points: 0 });
    },
  );

  it('does not count progress as evidence or infer a zero when the count is missing', () => {
    const status = completeSecurityScan();
    const progress: ScanStatus['progress'] = {
      basis: 'durable-outcomes-v1',
      requestedChecks: ['secret'],
      outcomes: { secret: 'checked' },
      checkedChecks: 1,
      resolvedChecks: 1,
    };
    const onlyProgress = calculateSecurityScore({ scanId: 'scan', state: 'completed', progress }, { asOf });
    expect(onlyProgress).toMatchObject({ score: null, state: 'unavailable' });
    expect(onlyProgress.checks[1]).toMatchObject({ outcome: 'incomplete', count: null });
    const secret = { ...status.perCheck!.secret!, findingCount: null };
    const noCount = calculateSecurityScore({ ...status, perCheck: { ...status.perCheck, secret } }, { asOf });
    expect(noCount.score).toBe(75);
    expect(noCount.checks[1]).toMatchObject({ outcome: 'incomplete', count: null });
  });

  it('does not give config points for checked status without the published rule evidence', () => {
    const result = calculateSecurityScore({ ...completeSecurityScan(), config: undefined }, { asOf });
    expect(result.score).toBe(80);
    expect(result.checks[2]).toMatchObject({ outcome: 'incomplete', count: null });
  });

  it('uses the single-check legacy selector but never treats omitted sibling checks as checked', () => {
    const secret = completeSecurityScan().perCheck!.secret!;
    const result = calculateSecurityScore(
      { scanId: 'legacy', state: 'completed', check: 'secret', perCheck: { secret } },
      { asOf },
    );
    expect(result.score).toBe(25);
    expect(result.checks[0]).toMatchObject({ outcome: 'not-requested', count: null });
  });

  it('caps checked CVE results when OS or Node coverage is missing or unsupported', () => {
    const status = completeSecurityScan();
    const vuln = {
      ...status.perCheck!.vuln!,
      os: undefined,
      node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' },
    } as const;
    const result = calculateSecurityScore({ ...status, perCheck: { ...status.perCheck, vuln } }, { asOf });
    expect(result).toMatchObject({ subtotal: 100, score: 69 });
    expect(result.limits.map((limit) => limit.reason)).toEqual([
      'os-coverage-incomplete',
      'node-coverage-incomplete',
    ]);
  });

  it('uses check timestamps and fails closed on legacy or inconsistent DB metadata', () => {
    const status = completeSecurityScan();
    const vuln = { ...status.perCheck!.vuln!, resultContractVersion: undefined };
    const secret = { ...status.perCheck!.secret!, checkedAt: '2026-11-31T02:00:00Z' };
    const result = calculateSecurityScore(
      { ...status, perCheck: { ...status.perCheck, vuln, secret } },
      { asOf },
    );
    expect(result.score).toBe(79);
    expect(result.limits.map((limit) => limit.reason)).toEqual([
      'db-freshness-unknown',
      'check-time-unknown',
    ]);
    expect(calculateSecurityScore(status, { asOf: NaN }).score).toBe(79);
    const contradictoryDb = { ...status.perCheck!.vuln!, usableUntil: checkedAt };
    expect(
      calculateSecurityScore({ ...status, perCheck: { ...status.perCheck, vuln: contradictoryDb } }, { asOf })
        .score,
    ).toBe(79);
  });

  it('ages preserved evidence against the actual evaluation clock, including saved-policy boundaries', () => {
    const status = completeSecurityScan();
    expect(calculateSecurityScore(status, { asOf: publicationDeadline - 1 }).score).toBe(100);
    expect(calculateSecurityScore(status, { asOf: publicationDeadline })).toMatchObject({
      score: 59,
      refreshAt: dbExpiry + 1,
      limits: [{ check: 'vuln', reason: 'db-stale', maximum: 59 }],
    });
    expect(calculateSecurityScore(status, { asOf: dbExpiry }).score).toBe(59);
    expect(calculateSecurityScore(status, { asOf: dbExpiry + 1 }).score).toBe(49);
    const old = calculateSecurityScore(status, { asOf: asOf + 14 * 86_400_000 + 1 });
    expect(old.limits).toContainEqual({ check: 'sbom', reason: 'check-too-old', maximum: 59 });
    expect(old.limits).toContainEqual({ check: 'secret', reason: 'check-too-old', maximum: 59 });
  });

  it('honors staleness recorded at evaluation time and the more-than-24h DB limit independently of publication', () => {
    const status = completeSecurityScan();
    const vuln = status.perCheck!.vuln!;
    const db = { ...vuln.db!, nextUpdate: '2026-11-03T08:00:00.000000000Z' };
    const delayedUpdate = { ...status, perCheck: { ...status.perCheck, vuln: { ...vuln, db } } };
    expect(calculateSecurityScore(delayedUpdate, { asOf: publicationDeadline }).score).toBe(100);
    expect(calculateSecurityScore(delayedUpdate, { asOf: publicationDeadline + 1 }).score).toBe(59);

    const policy = {
      ...vuln.dbPolicy!,
      evaluatedAt: publicationDeadline + 1,
      status: 'stale-but-usable',
      warnings: ['DB_DATA_OLDER_THAN_24H'],
    } as const;
    const stale = { ...vuln, db, dbPolicy: { ...policy, warnings: [...policy.warnings] } };
    const persisted = { ...status, perCheck: { ...status.perCheck, vuln: stale } };
    expect(calculateSecurityScore(persisted, { asOf: policy.evaluatedAt }).limits).toContainEqual({
      check: 'vuln',
      reason: 'db-stale',
      maximum: 59,
    });
  });

  it.each([
    ['LOW', 99],
    ['MEDIUM', 96],
    ['HIGH', 69],
    ['CRITICAL', 39],
    ['UNKNOWN', 39],
  ] as const)('scores whole-report %s using the declared severity weight and ceiling', (level, score) => {
    const result = calculateSecurityScore(completeSecurityScan({ vulnerabilities: 1 }), {
      asOf,
      vulnerabilitySeverityCounts: { ...zeroSeverities, [level]: 1 },
    });
    expect(result.score).toBe(score);
    expect(result.vulnerabilitySeverity).toMatchObject({ basis: 'complete' });
  });

  it('does not infer severity from counts or accept partial/invalid severity totals', () => {
    const status = completeSecurityScan({ vulnerabilities: 3 });
    for (const counts of [
      undefined,
      { ...zeroSeverities, LOW: 2 },
      { ...zeroSeverities, LOW: 4, HIGH: -1 },
    ]) {
      const result = calculateSecurityScore(status, { asOf, vulnerabilitySeverityCounts: counts });
      expect(result).toMatchObject({
        score: 19,
        subtotal: 55,
        vulnerabilitySeverity: { basis: 'total-only', counts: { CRITICAL: 0, UNKNOWN: 3 } },
      });
    }
  });

  it('discounts root and possible secrets separately and saturates penalties without negative scores', () => {
    const rootAndSecret = calculateSecurityScore(completeSecurityScan({ possibleSecrets: 1, root: true }), {
      asOf,
    });
    expect(rootAndSecret).toMatchObject({ score: 79, subtotal: 80 });
    expect(rootAndSecret.checks[1]).toMatchObject({ count: 1, deduction: 8, points: 17 });
    expect(rootAndSecret.checks[2]).toMatchObject({ count: 1, deduction: 12, points: 8 });

    const status = completeSecurityScan({ possibleSecrets: 1_000 });
    const secretOnly = { ...status, checks: ['secret' as const] };
    const saturated = calculateSecurityScore(secretOnly, { asOf });
    expect(saturated.score).toBe(0);
    expect(saturated.checks[1]).toMatchObject({ deduction: 25, points: 0 });
  });

  it('uses counts from the real comparison fixture without mistaking missing secrets for a zero', () => {
    const status = compareDemoStatus(compareDemoIds.b);
    const unclassified = calculateSecurityScore(status, { asOf });
    expect(unclassified.score).toBe(35);
    expect(unclassified.checks[1]).toMatchObject({ outcome: 'not-requested', count: null });
    const classified = calculateSecurityScore(status, {
      asOf,
      vulnerabilitySeverityCounts: { ...zeroSeverities, MEDIUM: 1, LOW: 1 },
    });
    expect(classified.score).toBe(70);
  });
});
