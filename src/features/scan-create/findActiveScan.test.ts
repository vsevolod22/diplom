import { expect, it, vi } from 'vitest';
import type { ScanStatus, ScanSummary } from '@/shared/api/scans/scanTransport';
import { activeScanTarget, findActiveScan } from './findActiveScan';
import type { ImageEligibility } from './scanCreateSchema';

const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/acme/widget@${digest}`;
const eligibility: ImageEligibility = {
  imageReference: image,
  eligibility: 'public-hub-profile',
  eligible: true,
  reason: 'READY',
  allowedCheckSets: [['secret', 'config']],
};
const target = activeScanTarget(image, ['secret', 'config'], eligibility)!;
const row: ScanSummary = {
  scanId: 'candidate',
  state: 'running',
  targetLabel: image,
  digest,
  platform: 'linux/amd64',
};
const status: ScanStatus = {
  scanId: row.scanId,
  state: 'queued',
  imageReference: image,
  digest,
  platform: row.platform,
  checks: ['config', 'secret'],
};

it('requires a current known profile, canonical pinned reference and selected checks', () => {
  expect(target).toMatchObject({ image, digest, platform: 'linux/amd64' });
  for (const reference of [
    'registry-1.docker.io/acme/widget:tag',
    digest,
    'registry-1.docker.io/acme/widget@sha256:a',
  ]) {
    expect(activeScanTarget(reference, ['secret'], { ...eligibility, imageReference: reference })).toBeNull();
  }
  expect(activeScanTarget(image, ['secret'], null)).toBeNull();
  expect(
    activeScanTarget(image, ['secret'], { ...eligibility, imageReference: image.replace('widget', 'other') }),
  ).toBeNull();
  expect(activeScanTarget(image, ['secret'], { ...eligibility, eligibility: 'unsupported' })).toBeNull();
  expect(activeScanTarget(image, [], eligibility)).toBeNull();
  expect(activeScanTarget(image, ['config', 'secret', 'config'], eligibility)?.checks).toEqual([
    'secret',
    'config',
  ]);
});

it.each([
  ['public-hub-profile', image],
  ['alpine-only', `registry-1.docker.io/library/alpine@${digest}`],
  [
    'isolated-exact-profile',
    'registry-1.docker.io/library/nginx@sha256:b17b00f7ef0038aeb11362157f49006a130628ee711cefcced871405d046f114',
  ],
  [
    'qualified-exact-profile',
    'registry-1.docker.io/library/nginx@sha256:0dcc88822d45581e65ae329f8be769762bf628d3b2bb7d2a077d4aa5c98b30e3',
  ],
] as const)('uses the pinned platform of %s even when new launches are unavailable', (profile, reference) => {
  expect(
    activeScanTarget(reference, ['secret'], {
      ...eligibility,
      imageReference: reference,
      eligibility: profile,
      eligible: false,
      reason: 'SCANNER_UNAVAILABLE',
      ...(profile === 'qualified-exact-profile'
        ? { qualificationId: 'fixture', allowedCheckSets: [['secret']] }
        : {}),
    })?.platform,
  ).toBe('linux/amd64');
});

it('reads one bounded page, then only possible matches, stopping at the first verified check set', async () => {
  const excluded: Partial<ScanSummary>[] = [
    { state: 'cancelling' },
    { state: 'cancelled' },
    { state: 'failed' },
    { state: 'completed' },
    { state: 'partial' },
    { digest: undefined },
    { platform: undefined },
    { platform: 'linux/arm64' },
    { digest: `sha256:${'b'.repeat(64)}` },
    { targetLabel: image.replace('widget', 'other') },
    { targetLabel: image.split('@')[0] + ':latest' },
  ];
  const scans = [
    ...excluded.map((change, i) => ({ ...row, scanId: `excluded-${i}`, ...change })),
    { ...row, state: 'queued' as const, scanId: 'other-checks' },
    row,
    { ...row, scanId: 'later' },
  ];
  const listPage = vi.fn().mockResolvedValue({ scans, nextCursor: '100:50' });
  const get = vi.fn(
    async (id: string): Promise<ScanStatus> =>
      id === row.scanId ? status : { ...status, scanId: id, checks: ['secret'] },
  );
  const signal = new AbortController().signal;
  await expect(findActiveScan({ listPage, get }, target, signal)).resolves.toEqual({
    scanId: row.scanId,
    state: 'queued',
  });
  expect(listPage.mock.calls).toEqual([[undefined, signal]]);
  expect(get.mock.calls).toEqual([
    ['other-checks', signal],
    [row.scanId, signal],
  ]);
});

it('stops after five status GETs even if there are more candidates on the page', async () => {
  const candidates = Array.from({ length: 6 }, (_, index) => ({ ...row, scanId: `candidate-${index}` }));
  const listPage = vi.fn().mockResolvedValue({ scans: candidates, nextCursor: '100:50' });
  const get = vi.fn(
    async (scanId: string): Promise<ScanStatus> => ({ ...status, scanId, state: 'completed' }),
  );
  const signal = new AbortController().signal;
  await expect(findActiveScan({ listPage, get }, target, signal)).resolves.toBeNull();
  expect(listPage.mock.calls).toEqual([[undefined, signal]]);
  expect(get.mock.calls).toEqual(candidates.slice(0, 5).map((scan) => [scan.scanId, signal]));
});

it('can confirm a legacy status without a reference by the exact pinned row for that same ID', async () => {
  const listPage = vi.fn().mockResolvedValue({ scans: [row], nextCursor: null });
  const get = vi.fn().mockResolvedValue({ ...status, imageReference: undefined });
  const signal = new AbortController().signal;
  await expect(findActiveScan({ listPage, get }, target, signal)).resolves.toEqual({
    scanId: row.scanId,
    state: 'queued',
  });
});

it.each<Partial<ScanStatus>>([
  { scanId: 'other' },
  { state: 'cancelling' },
  { state: 'completed' },
  { state: 'cancelled' },
  { digest: undefined },
  { digest: `sha256:${'b'.repeat(64)}` },
  { platform: 'linux/arm64' },
  { platform: undefined },
  { imageReference: image.replace('widget', 'other') },
  { checks: undefined },
  { checks: [] },
  { checks: ['config', 'config'] },
  { checks: ['config', 'sbom'] },
  { checks: ['secret', 'config', 'vuln'] },
])('does not confirm inconsistent, inactive or incomplete status %j', async (change) => {
  const listPage = vi.fn().mockResolvedValue({ scans: [row], nextCursor: '100:50' });
  const get = vi.fn().mockResolvedValue({ ...status, ...change });
  await expect(findActiveScan({ listPage, get }, target, new AbortController().signal)).resolves.toBeNull();
  expect(listPage).toHaveBeenCalledTimes(1);
});
