import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
  imageDiscoveryErrorCode,
  parseImageDiscoveryPage,
} from '@/features/scan-create/model/parseImageDiscoveryPage';

const repository = 'acme/widget';
const tag = 'ReleaseCandidate';
const item = {
  label: tag,
  reference: `registry-1.docker.io/${repository}:${tag}`,
  scannable: false,
  eligibility: 'unsupported',
  reason: 'Synthetic candidate',
  kind: 'tag',
  tagConfirmed: true,
  checks: { secret: false, sbom: false, vuln: 'unsupported' },
} as const;

function page(items: unknown[] = [item]) {
  return {
    items,
    nextCursor: null,
    state: 'terminal',
    loaded: items.length,
    pages: 1,
    policy: {
      pageSize: 12,
      maxPages: 5,
      maxCandidates: 60,
      maxActivePerProcess: 8,
      maxActivePerSubject: 2,
      maxRequestsPerSubject: 30,
      rateWindowMs: 60_000,
      maxSessions: 1024,
      maxRateEntries: 1024,
      scope: 'process-local',
    },
  };
}

describe('parseImageDiscoveryPage', () => {
  it('returns the page with matching confirmed tags in order and with case preserved', () => {
    const data = page([item, { ...item, label: 'v1', reference: `registry-1.docker.io/${repository}:v1` }]);
    expect(parseImageDiscoveryPage(data, repository)).toEqual(data);
  });

  it('rejects a confirmed tag from a different repository', () => {
    expect(() => parseImageDiscoveryPage(page(), 'acme/other')).toThrow('Discovery repository mismatch');
  });

  it('rejects an unverifiable repository even without a repository filter', () => {
    const data = page([{ ...item, reference: `registry-1.docker.io/widget:${tag}` }]);
    expect(() => parseImageDiscoveryPage(data, null)).toThrow('Discovery repository mismatch');
  });

  it('accepts repository results only without a repository filter', () => {
    const data = page([{ ...item, kind: 'repository', tagConfirmed: false }]);
    expect(parseImageDiscoveryPage(data, null)).toEqual(data);
    expect(() => parseImageDiscoveryPage(data, repository)).toThrow('Discovery repository mismatch');
  });

  it('rejects a digest presented as a confirmed tag for the matching repository', () => {
    const data = page([
      { ...item, reference: `registry-1.docker.io/${repository}@sha256:${'a'.repeat(64)}` },
    ]);
    expect(() => parseImageDiscoveryPage(data, repository)).toThrow('Discovery repository mismatch');
  });

  it('preserves the Zod error for invalid confirmation before checking the repository', () => {
    const data = page([{ ...item, tagConfirmed: false }]);
    expect(() => parseImageDiscoveryPage(data, 'acme/other')).toThrow(ZodError);
  });
});

describe('imageDiscoveryErrorCode', () => {
  it.each(['IMAGE_SEARCH_EXPIRED', 'A'.repeat(64), ''])('returns only the bounded code %j', (errorCode) => {
    expect(imageDiscoveryErrorCode({ errorCode, detail: 'Synthetic upstream detail' })).toBe(errorCode);
  });

  it.each([null, { detail: 'Synthetic upstream detail' }, { errorCode: 410 }, { errorCode: 'A'.repeat(65) }])(
    'returns undefined for invalid error payload %j',
    (data) => expect(imageDiscoveryErrorCode(data)).toBeUndefined(),
  );
});
