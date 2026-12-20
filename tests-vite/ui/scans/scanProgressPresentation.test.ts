import { describe, expect, it } from 'vitest';
import { scanCheckSnapshot, scanProgressPresentation } from '@/features/scans/scanProgressPresentation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

const scan = (patch: Partial<ScanStatus> = {}): ScanStatus => ({
  scanId: 'presentation-test',
  state: 'running',
  checks: ['secret', 'sbom'],
  percent: null,
  ...patch,
});

describe('scan progress presentation sources', () => {
  it.each([0, 5, 12.5, 99])('keeps explicit server %s independent of local estimates', (percent) => {
    for (const estimate of [null, 0, 50, 95]) {
      expect(scanProgressPresentation(scan({ percent }), estimate)).toEqual({
        source: 'server',
        percent,
        awaitingCompletion: false,
      });
    }
  });

  it.each(['queued', 'running', 'cancelling', 'partial', 'failed', 'cancelled'] as const)(
    'never presents 100 for %s, even if a server percentage says so',
    (state) => {
      const value = scanProgressPresentation(scan({ state, percent: 100 }), 25);
      expect(value.percent).not.toBe(100);

      if (state === 'running' || state === 'cancelling') {
        expect(value).toEqual({ source: 'unknown', percent: null, awaitingCompletion: true });
      }
    },
  );

  it.each([undefined, null, 0, 50, 100, NaN, Infinity, -1, 101])(
    'completed overrides percent=%s',
    (percent) => {
      expect(scanProgressPresentation(scan({ state: 'completed', percent }), null, true)).toEqual({
        source: 'completed',
        percent: 100,
        awaitingCompletion: false,
      });
    },
  );

  it('does not mistake numerical equality or missing server data for server provenance', () => {
    expect(scanProgressPresentation(scan({ percent: 20 }), 20).source).toBe('server');
    expect(scanProgressPresentation(scan(), 20)).toEqual({
      source: 'unknown',
      percent: null,
      awaitingCompletion: false,
    });
    for (const percent of [NaN, Infinity, -1, 101]) {
      expect(scanProgressPresentation(scan({ percent }), 20)).toEqual({
        source: 'unknown',
        percent: null,
        awaitingCompletion: false,
      });
    }
  });

  it.each([0, 5, 50, 95, NaN, Infinity, -1, 100, 101])(
    'ignores local estimate %s instead of presenting elapsed time as measured work',
    (estimate) => {
      expect(scanProgressPresentation(scan(), estimate)).toEqual({
        source: 'unknown',
        percent: null,
        awaitingCompletion: false,
      });
    },
  );

  it('never uses an estimate for a native list row with no check selection', () => {
    expect(scanProgressPresentation(scan({ checks: undefined }), 50, true)).toEqual({
      source: 'unknown',
      percent: null,
      awaitingCompletion: false,
    });
  });
});

describe('one snapshot for panel counts and detail outcomes', () => {
  it('prefers durable outcomes and never synthesizes unpublished reasons or versions', () => {
    const value = scan({
      progress: {
        basis: 'durable-outcomes-v1',
        requestedChecks: ['secret', 'sbom'],
        outcomes: { secret: 'checked', sbom: 'failed' },
        resolvedChecks: 2,
        checkedChecks: 1,
      },
      perCheck: { secret: null, sbom: null },
    });
    expect(scanCheckSnapshot(value)).toEqual({
      requested: ['secret', 'sbom'],
      known: true,
      resolved: 2,
      checked: 1,
      entries: [
        { check: 'secret', outcome: 'checked', result: undefined },
        { check: 'sbom', outcome: 'failed', result: undefined },
      ],
    });
    expect(scanProgressPresentation({ ...value, percent: 90 }, 30)).toEqual({
      source: 'unknown',
      percent: null,
      awaitingCompletion: true,
    });
  });

  it('does not borrow results from unselected, mismatched or contradicting checks', () => {
    const value = scan({
      progress: {
        basis: 'durable-outcomes-v1',
        requestedChecks: ['secret'],
        outcomes: { secret: 'failed' },
        resolvedChecks: 1,
        checkedChecks: 0,
      },
      perCheck: { secret: { check: 'secret', coverage: 'image', outcome: 'checked', scannerVersion: 'old' } },
    });
    expect(scanCheckSnapshot(value).entries).toEqual([
      { check: 'secret', outcome: 'failed', result: undefined },
    ]);
    expect(
      scanCheckSnapshot(
        scan({
          checks: ['secret'],
          perCheck: {
            secret: { check: 'sbom', coverage: 'image', outcome: 'checked' },
            sbom: { check: 'sbom', coverage: 'image', outcome: 'checked' },
          },
        }),
      ).resolved,
    ).toBe(0);
  });

  it('supports legacy single checks without turning unknown counts into zero', () => {
    const result = { check: 'secret', coverage: 'image', outcome: 'checked' } as const;
    expect(
      scanCheckSnapshot(scan({ checks: undefined, check: 'secret', perCheck: { secret: result } })),
    ).toMatchObject({
      requested: ['secret'],
      known: true,
      resolved: 1,
      checked: 1,
    });
    expect(scanCheckSnapshot(scan({ checks: undefined, perCheck: {} }))).toMatchObject({
      requested: [],
      known: false,
      resolved: null,
      checked: null,
    });
  });
});
