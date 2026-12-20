import { expect, it, vi } from 'vitest';
import {
  planReleaseCoverage,
  readReleaseCoverage,
  releaseCoverageResults,
} from '@/features/release-verification/releaseCoverage';
import { parseCoverageManifest } from '@/features/release-verification/releaseCoverageManifest';
import type { ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';

const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/acme/api@${digest}`;
const otherImage = `registry-1.docker.io/acme/worker@${digest}`;
const platform = 'linux/amd64';
const pair = `${image} ${platform}`;

function rows(input: string) {
  const manifest = parseCoverageManifest(input);

  if ('error' in manifest) {
    throw new Error(manifest.error);
  }

  return manifest.rows;
}

function history(scanId: string, patch: Partial<ScanSummary> = {}): ScanSummary {
  return { scanId, state: 'completed', targetLabel: image, digest, platform, ...patch };
}

function saved(row: ScanSummary, patch: Partial<ScanStatus> = {}): ScanStatus {
  return {
    scanId: row.scanId,
    state: row.state,
    imageReference: row.targetLabel,
    digest: row.digest,
    platform: row.platform,
    checks: ['sbom'],
    perCheck: { sbom: { check: 'sbom', coverage: 'image', outcome: 'checked', componentCount: 1 } },
    ...patch,
  };
}

it('parses a service manifest with source line numbers and distinct required checks', () => {
  expect(rows(`\nсервис-1\t${pair} secret,vuln-os,secret\r\napi ${image} linux/arm/v7 config`)).toEqual([
    { line: 2, service: 'сервис-1', image, platform, checks: ['secret', 'vuln-os'] },
    { line: 3, service: 'api', image, platform: 'linux/arm/v7', checks: ['config'] },
  ]);
});

it.each([
  [' ', /хотя бы один сервис/],
  [`api ${image.replace('@', ':tag@')} ${platform} secret`, /Строка 1: нужна каноническая ссылка/],
  [`api ${image} amd64 secret`, /Строка 1: укажите платформу/],
  [`api ${pair} secret,unknown`, /Строка 1: выберите проверки/],
  [`api ${pair} secret`.padEnd(4097), /4096 символов/],
  [Array.from({ length: 11 }, (_, i) => `svc${i} ${pair} secret`).join('\n'), /не больше 10 строк/],
])('rejects invalid or oversized manifests (%#)', (input, message) => {
  expect(parseCoverageManifest(input)).toEqual({ error: expect.stringMatching(message) });
});

it('never reads a tag, a different repository with the same digest, a wrong platform or an active scan', async () => {
  const plan = planReleaseCoverage(rows(`api ${pair} secret\nworker ${otherImage} ${platform} sbom`), [
    history('tag', { targetLabel: 'registry-1.docker.io/acme/api:current' }),
    history('wrong-digest', { digest: `sha256:${'b'.repeat(64)}` }),
    history('wrong-repo', { targetLabel: `registry-1.docker.io/acme/other@${digest}` }),
    history('wrong-platform', { targetLabel: otherImage, platform: 'linux/arm64' }),
    history('running', { state: 'running' }),
  ]);
  const get = vi.fn<ScanTransport['get']>();
  const statuses = await readReleaseCoverage(plan, { get }, new AbortController().signal);
  expect(get).not.toHaveBeenCalled();
  expect(releaseCoverageResults(plan, statuses, true).map((row) => row.checks[0])).toEqual([
    { check: 'secret', kind: 'unknown', note: 'Точный запуск ещё не завершён.' },
    { check: 'sbom', kind: 'unknown', note: expect.stringContaining('linux/arm64') },
  ]);
});

it('bounds report reads per target and batches at most three at once without downgrading verified coverage', async () => {
  const api = Array.from({ length: 4 }, (_, i) => history(`api-${i}`));
  const worker = Array.from({ length: 4 }, (_, i) => history(`worker-${i}`, { targetLabel: otherImage }));
  const plan = planReleaseCoverage(
    rows(`api ${pair} secret,sbom\ncopy ${pair} secret\nworker ${otherImage} ${platform} secret`),
    [...api, ...worker],
  );
  const release: Array<() => void> = [];
  const get = vi.fn<ScanTransport['get']>().mockImplementation(
    (id) =>
      new Promise((resolve) => {
        const row = [...api, ...worker].find((item) => item.scanId === id)!;
        release.push(() => resolve(saved(row)));
      }),
  );
  const pending = readReleaseCoverage(plan, { get }, new AbortController().signal);
  expect(get.mock.calls.map(([id]) => id)).toEqual(['api-0', 'api-1', 'api-2']);
  release[0]();
  await Promise.resolve();
  expect(get).toHaveBeenCalledTimes(3);
  release[1]();
  release[2]();
  await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(6));
  expect(get.mock.calls.map(([id]) => id)).toEqual([
    'api-0',
    'api-1',
    'api-2',
    'worker-0',
    'worker-1',
    'worker-2',
  ]);
  release.slice(3).forEach((finish) => finish());
  const results = releaseCoverageResults(plan, await pending, true);
  expect(results.map((row) => row.checks.map((check) => check.kind))).toEqual([
    ['unknown', 'covered'],
    ['unknown'],
    ['unknown'],
  ]);
  expect(results[0].checks[0].note).toMatch(/лимит.*3 из 4/);
  expect(results[0].checks[1].source?.scanId).toBe('api-0');
});

it.each<Partial<ScanStatus>>([
  { scanId: 'other-id' },
  { imageReference: otherImage },
  { imageReference: undefined },
  { platform: 'linux/arm64' },
  { digest: undefined },
  { state: 'failed' },
])('does not use a status with unconfirmed identity (%j)', async (patch) => {
  const row = history('api-1');
  const plan = planReleaseCoverage(rows(`api ${pair} sbom`), [row]);
  const get = vi.fn<ScanTransport['get']>().mockResolvedValue(saved(row, patch));
  const statuses = await readReleaseCoverage(plan, { get }, new AbortController().signal);
  expect(releaseCoverageResults(plan, statuses, true)[0].checks).toEqual([
    { check: 'sbom', kind: 'unknown', note: expect.stringContaining('подтвердить точный отчёт') },
  ]);
});

it('treats a failed read or concurrent active scan as unknown, not as evidence of no request', async () => {
  const [unrequested, unreadable] = [history('older'), history('unreadable')];
  const get = vi
    .fn<ScanTransport['get']>()
    .mockResolvedValueOnce(saved(unrequested))
    .mockRejectedValueOnce(new Error('Read failed'));
  const manifest = rows(`api ${pair} secret`);
  const plan = planReleaseCoverage(manifest, [unrequested, unreadable]);
  const statuses = await readReleaseCoverage(plan, { get }, new AbortController().signal);
  expect(get).toHaveBeenCalledTimes(2);
  expect(releaseCoverageResults(plan, statuses, true)[0].checks[0]).toMatchObject({ kind: 'unknown' });
  const activePlan = planReleaseCoverage(manifest, [unrequested, history('active', { state: 'queued' })]);
  expect(releaseCoverageResults(activePlan, statuses, true)[0].checks[0]).toMatchObject({
    kind: 'unknown',
    note: 'Точный запуск ещё не завершён.',
  });
});

it('uses separate saved CVE scope outcomes, never the aggregate for an absent or unsupported scope', () => {
  const row = history('api-1');
  const plan = planReleaseCoverage(rows(`api ${pair} vuln,vuln-os,vuln-node`), [row]);
  const result = { check: 'vuln', coverage: 'image', outcome: 'checked', findingCount: 0 } as const;
  const getResults = (vuln: NonNullable<ScanStatus['perCheck']>['vuln']) =>
    releaseCoverageResults(
      plan,
      new Map([[row.scanId, saved(row, { checks: ['vuln'], perCheck: { vuln } })]]),
      false,
    )[0].checks;

  expect(getResults(result).map(({ kind }) => kind)).toEqual(['covered', 'unknown', 'unknown']);
  expect(
    getResults({
      ...result,
      os: { outcome: 'checked' },
      node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_ABSENT' },
    }),
  ).toMatchObject([
    { kind: 'covered' },
    { kind: 'covered', source: { scanId: row.scanId } },
    { kind: 'unknown', note: 'Сведения о пакетах Node.js отсутствуют' },
  ]);
});
