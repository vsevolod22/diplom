import { afterEach, expect, it, vi } from 'vitest';
import { CveReportContractError } from '@/shared/api/scans/cveDbMetadata';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { collectSummarySources, SummaryError } from '@/shared/api/scans/llmSummaryClient';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { parseCurrentVuln, type ScanStatus } from '@/shared/api/scans/scanTransport';
import { checkedAt, finding, image, scanId } from '../reportViewSynthetic';

const counts = { cve: 1, debianTemp: 1, debianDla: 1 };
const status: ScanStatus = {
  scanId,
  state: 'completed',
  digest: image.split('@')[1],
  platform: 'linux/amd64',
  profile: PUBLIC_IMAGE_PROFILE,
  identifierCounts: counts,
  checks: ['vuln'],
  perCheck: { vuln: { check: 'vuln', coverage: 'image', outcome: 'checked', findingCount: 3 } },
};
const page = {
  outcome: 'checked',
  coverage: 'image',
  image,
  platform: status.platform,
  profile: status.profile,
  scannerVersion: 'synthetic',
  checkedAt,
  findingCount: 3,
  identifierCounts: counts,
};
const temporary = { ...finding(1), ecosystem: 'deb', cveId: 'TEMP-0000001-ABCDEF' };
const dla = { ...finding(2), ecosystem: 'deb', cveId: 'DLA-42-1' };
const first = { ...page, findings: [finding(0), temporary], nextCursor: 2 };
const last = { ...page, findings: [dla], nextCursor: null };

function collect(secondPage: unknown) {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json(first))
    .mockResolvedValueOnce(Response.json(secondPage));
  vi.stubGlobal('fetch', fetcher);
  const transport = createAuthorizedScanTransport({ subject: 'fixture', currentSubject: () => 'fixture' });
  const read = collectSummarySources(transport, status, new AbortController().signal);

  return { read, fetcher };
}

afterEach(() => vi.unstubAllGlobals());

it('keeps CVE, temporary Debian IDs and DLAs in page order across a numeric cursor', async () => {
  const { read, fetcher } = collect(last);
  const sources = await read;

  expect(sources.map((source) => source.label)).toEqual([
    'CVE-2026-1000 · HIGH',
    'TEMP-0000001-ABCDEF · Debian advisory (не CVE) · HIGH',
    'DLA-42-1 · Debian DLA advisory (не CVE) · HIGH',
  ]);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    `/api/v1/browser/scans/${scanId}/vuln?limit=50`,
    `/api/v1/browser/scans/${scanId}/vuln?limit=50&cursor=2`,
  ]);
});

it('rejects a valid final page from a different report before accepting its sources', async () => {
  const { read } = collect({ ...last, identifierCounts: { ...counts, cve: 0, debianDla: 2 } });
  await expect(read).rejects.toBeInstanceOf(SummaryError);
  await expect(read).rejects.toMatchObject({ code: 'STALE' });
});

it('detects an incorrect total by identifier kind even if every page is individually valid', async () => {
  const { read } = collect({ ...last, findings: [finding(2)] });
  await expect(read).rejects.toMatchObject({ code: 'INVALID' });
});

it('rejects extra Debian rows on a partial page and never falls back from malformed v2 evidence', () => {
  expect(() =>
    parseCurrentVuln({ ...first, findings: [temporary, { ...temporary, findingId: 'another' }] }),
  ).toThrow(CveReportContractError);
  expect(() => parseCurrentVuln({ ...first, resultContractVersion: 2 })).toThrow(CveReportContractError);
});
