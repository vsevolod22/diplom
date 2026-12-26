import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import * as scanSessionApi from '@/shared/api/auth/scanSession';
import { createGitHubScanTransport } from '@/shared/api/scans/githubScanTransport';
import { chatSourceSchema } from '@/shared/api/scans/llmChatContract';

const finding = {
  packageName: '@scope/example',
  installedVersion: '1.0.0',
  fixedVersion: '2.0.0',
  severity: 'HIGH',
};
const id = 'GHSA-abcd-efgh-ijkl';
const manifest = 'package-lock.json';
const stamp = '2026-12-10T10:00:00.000Z';
const scanId = '00000000-0000-4000-8000-000000000001';
const session = { subject: 'github-report-fixture', generation: 1 };

beforeEach(() => {
  vi.spyOn(scanSessionApi, 'scanSession').mockReturnValue(session);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function reportAccepts(fields: object) {
  const report = {
    version: 1,
    commitUrl: `https://github.com/example/project/commit/${'a'.repeat(40)}`,
    archiveSha256: 'b'.repeat(64),
    checkedAt: stamp,
    trackedFiles: 1,
    inspectedFiles: 1,
    omittedFiles: 0,
    dependencies: { outcome: 'checked', lockfiles: [manifest], packages: [] },
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: stamp,
      findings: [{ manifest, id, ...finding, ...fields }],
    },
    secrets: { outcome: 'checked', inspectedFiles: 1, findings: [] },
    configuration: { outcome: 'checked', inspectedFiles: 1, findings: [] },
  };
  const scan = { scanId, state: 'completed', commitUrl: report.commitUrl, createdAt: stamp, report };
  vi.stubGlobal('fetch', async () => Response.json(scan));
  const transport = createGitHubScanTransport(session);
  try {
    const result = await transport.get(scanId, new AbortController().signal);

    return !!result.report;
  } catch (error) {
    if (!(error instanceof ZodError)) {
      throw error;
    }

    return false;
  }
}

function chatAccepts(fields: object) {
  return chatSourceSchema.safeParse({
    scanId,
    digest: `sha256:${'b'.repeat(64)}`,
    platform: 'source',
    reportVersion: 'c'.repeat(64),
    finding: {
      check: 'vuln',
      findingId: 'advisory-1',
      advisoryId: id,
      reportedFix: true,
      ...finding,
      ...fields,
    },
  }).success;
}

it('preserves the separate package, manifest and reported-fix rules for the report and chat', async () => {
  expect(await reportAccepts({})).toBe(true);
  expect(chatAccepts({})).toBe(true);
  expect(await reportAccepts({ packageName: 'a'.repeat(214) })).toBe(true);
  expect(await reportAccepts({ packageName: 'a'.repeat(215) })).toBe(false);
  expect(chatAccepts({ packageName: 'a'.repeat(215) })).toBe(true);
  expect(chatAccepts({ manifest })).toBe(false);
  expect(await reportAccepts({ reportedFix: true })).toBe(false);
  expect(await reportAccepts({ fixedVersion: null })).toBe(true);
  expect(chatAccepts({ fixedVersion: null })).toBe(false);
  expect(chatAccepts({ fixedVersion: null, reportedFix: false })).toBe(true);
});

it('enforces the same version list and plain summary constraints in both payloads', async () => {
  for (const accepts of [reportAccepts, chatAccepts]) {
    expect(await accepts({ summary: 'x'.repeat(400) })).toBe(true);
    for (const summary of ['', 'x'.repeat(401), 'https://example.invalid/', '<b>', 'text\u202e', '\t']) {
      expect(await accepts({ summary })).toBe(false);
    }

    const fixes = ['1.2.0', '2.0.0'];
    expect(await accepts({ fixedVersions: fixes })).toBe(false);
    expect(await accepts({ fixedVersion: null, fixedVersions: fixes })).toBe(true);
    for (const fixedVersions of [
      [],
      ['1.0'],
      ['1.0', '1.0'],
      ['1.0', 'bad'],
      Array.from({ length: 13 }, (_, i) => `${i}`),
    ]) {
      expect(await accepts({ fixedVersion: null, fixedVersions })).toBe(false);
    }
  }
});
