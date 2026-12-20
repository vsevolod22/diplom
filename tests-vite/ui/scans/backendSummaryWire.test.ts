import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  createSummaryClient,
  summaryContextSchema,
  summaryReplySchema,
  type SummaryReply,
} from '@/shared/api/scans/llmSummaryClient';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { binding, json } from './llmChatFixtures';
import { publicMetadata, publicPolicy } from './publicLlmFixtures';

// Run the real service projection, selection, preparation and reply validation with pure
// in-memory collaborators. No HTTP server, auth/SQLite store, credentials or provider I/O.
vi.mock('../../../server/api/src/auth/auth.store.js', () => ({ AuthStore: class {} }));
vi.mock('../../../server/api/src/scans/scans.service.js', () => ({ ScansService: class {} }));
vi.mock('../../../server/api/src/auth/auth.controller.js', () => ({ tokenFrom: vi.fn() }));
vi.mock('../../../server/api/src/llm/browser-identity.js', () => ({
  browserIdentity: vi.fn(),
  BROWSER_SCAN_LOCAL_ORIGIN: Symbol('fixture-origin'),
}));
vi.mock('../../../server/api/src/llm/history-runtime.js', () => ({
  HistoryRuntime: class {
    close() {}
  },
}));
vi.mock('../../../server/api/src/llm/history-ingress.js', () => ({ historyBodyParsed: vi.fn() }));
const { LlmService } = await import(/* @vite-ignore */ '../../../server/api/src/llm/' + 'llm.service.ts');
const { prepareSummary } = await import(
  /* @vite-ignore */ '../../../server/api/src/llm/' + 'prepared-request.ts'
);

const owner = new QueryClient();
beforeEach(() => transitionScanSession('summary-wire-owner', owner, true));
afterEach(() => {
  transitionScanSession(null, owner, true);
  owner.clear();
  vi.restoreAllMocks();
});

function reportFixture(kind: 'public' | 'secret' | 'legacy' = 'public') {
  const count = 40;
  const findings = Array.from({ length: count }, (_, index) =>
    kind === 'secret'
      ? {
          check: 'secret',
          findingId: `secret-0-${index}`,
          severity: 'UNKNOWN',
          ruleId: `rule-${'a'.repeat(16)}`,
          line: index,
          evidenceRef: `result-0-secret-${index}`,
        }
      : {
          check: 'vuln',
          findingId: `vuln-${index.toString(16).padStart(64, '0')}`,
          severity: 'LOW',
          cveId:
            index === count - 1 && kind === 'public' ? 'TEMP-1234567-ABCDEF' : `CVE-2026-${1000 + index}`,
          ecosystem: kind === 'legacy' ? 'apk' : 'deb',
          severitySources: ['nvd'],
          provenanceRef: `target-${'d'.repeat(64)}`,
          advisoryState: 'unknown',
          fixedVersionReported: index % 2 === 0,
          ...(kind === 'legacy'
            ? {}
            : {
                identifierKind: index === count - 1 ? 'debian-temp' : 'cve',
                packageName: `package-${index}`,
                installedVersion: '1.0',
                fixedVersion: index % 2 === 0 ? '2.0' : null,
              }),
        },
  );
  const checked = { ...publicMetadata.coverage.vuln, findingCount: count };
  const coverage =
    kind === 'secret'
      ? {
          ...publicMetadata.coverage,
          secret: checked,
          vuln: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
        }
      : { ...publicMetadata.coverage, vuln: checked };

  return {
    ...binding,
    state: 'completed',
    attempt: 1,
    requestedChecks: [kind === 'secret' ? 'secret' : 'vuln'],
    findingCount: count,
    findings,
    coverage,
    ...(kind === 'legacy'
      ? {}
      : {
          profile: PUBLIC_IMAGE_PROFILE,
          ...(kind === 'secret' ? {} : { identifierCounts: { cve: count - 1, debianTemp: 1 } }),
          findingCounts: {
            byCheck: {
              secret: kind === 'secret' ? count : null,
              sbom: null,
              vuln: kind === 'secret' ? null : count,
              config: null,
            },
            bySeverity: {
              UNKNOWN: kind === 'secret' ? count : 0,
              LOW: kind === 'secret' ? 0 : count,
              MEDIUM: 0,
              HIGH: 0,
              CRITICAL: 0,
            },
          },
        }),
    checkedIsNotSafe: true,
    omittedEvidence:
      kind === 'legacy'
        ? 'All free text, URLs, credentials, env, package strings and raw output excluded'
        : 'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts',
  };
}

async function produce(kind: 'public' | 'secret' | 'legacy' = 'public', citedIndex = 0) {
  const report = reportFixture(kind);
  const ledger = {
    policy: { requestInput: 65536 },
    reserve: vi.fn(() => 'reservation'),
    dispatch: vi.fn(() => true),
    observe: vi.fn(() => true),
    release: vi.fn(),
  };
  const provider = {
    prepare: prepareSummary,
    summarizePrepared: vi.fn(
      async (
        prepared: { body: string },
        _policy: unknown,
        _signal: AbortSignal,
        observer: { observe: (value: unknown) => void },
      ) => {
        const sent = JSON.parse(JSON.parse(prepared.body).messages[1].content);
        observer.observe({ input: 100, output: 20, costMicros: 0 });

        return {
          ...binding,
          // The service, not this stub, adds kind/scannerFacts and the complete public DTO.
          hypotheses: [
            {
              text: 'Сканер сообщил о находке; совместимость исправления следует проверить.',
              citations: [sent.findings[citedIndex].findingId],
            },
          ],
        };
      },
    ),
  };
  const service = new LlmService(
    { read: () => report },
    {
      policy: () => publicPolicy,
      provider: () => provider,
    },
    { ledger: () => ledger },
  );
  const signal = new AbortController().signal;
  const context = summaryContextSchema.parse(
    service.context({ subject: 'summary-wire-owner' }, binding.scanId),
  );
  // JSON round-trip only: never reconstruct/narrow the DTO returned by LlmService.summary().
  const wire: SummaryReply = JSON.parse(
    JSON.stringify(
      await service.summary(
        () => ({ subject: 'summary-wire-owner', scope: ['scan:read'] }),
        binding.scanId,
        {
          reportVersion: binding.reportVersion,
          consent: { accepted: true, policyVersion: publicPolicy.version },
        },
        signal,
      ),
    ),
  );
  expect(provider.summarizePrepared).toHaveBeenCalledTimes(1);
  expect(ledger.dispatch).toHaveBeenCalledTimes(1);
  service.onModuleDestroy();

  return { wire, context };
}

it('accepts the actual complete native LlmService DTO unchanged through POST and recovery GET clients', async () => {
  const { wire, context } = await produce();
  expect(wire).toMatchObject({
    findingCount: 40,
    identifierCounts: { cve: 39, debianTemp: 1 },
    findingCounts: { byCheck: { vuln: 40 }, bySeverity: { LOW: 40 } },
    coverage: { vuln: { outcome: 'checked', findingCount: 40 } },
    contextSelection: {
      totalFindings: 40,
      selectedFindings: 8,
      omittedFindings: 32,
      strategy: 'all-critical-and-unknown-then-severity',
    },
  });
  expect(wire.contextSelection!.selectedFindingIds).toHaveLength(8);
  expect(wire.scannerFacts).toHaveLength(1); // Cited facts, not the entire selected/whole report.
  expect(wire.scannerFacts[0]).toMatchObject({
    packageName: 'package-0',
    installedVersion: '1.0',
    fixedVersion: '2.0',
  });
  expect(summaryReplySchema.parse(wire)).toEqual(wire);
  const fetcher = vi.fn<typeof fetch>(async () => json(wire));
  const client = createSummaryClient(scanSession(), fetcher);
  await expect(client.summary(context, new AbortController().signal, 'explicit')).resolves.toEqual(wire);
  await expect(client.existing(context, new AbortController().signal)).resolves.toEqual(wire);
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
});

it('preserves an unknown fixed version from the actual public producer as null', async () => {
  const { wire, context } = await produce('public', 1);
  expect(wire.scannerFacts[0]).toMatchObject({
    packageName: 'package-1',
    installedVersion: '1.0',
    fixedVersion: null,
    fixedVersionReported: false,
  });
  expect(summaryReplySchema.parse(wire)).toEqual(wire);
  const client = createSummaryClient(
    scanSession(),
    vi.fn(async () => json(wire)),
  );
  await expect(client.summary(context, new AbortController().signal, 'explicit')).resolves.toEqual(wire);
});

it('keeps the actual legacy service reply readable without adding public metadata', async () => {
  const { wire, context } = await produce('legacy');
  for (const key of ['findingCount', 'identifierCounts', 'findingCounts', 'coverage', 'contextSelection']) {
    expect(wire).not.toHaveProperty(key);
  }
  expect(summaryReplySchema.parse(wire)).toEqual(wire);
  const client = createSummaryClient(
    scanSession(),
    vi.fn(async () => json(wire)),
  );
  await expect(client.summary(context, new AbortController().signal, 'explicit')).resolves.toEqual(wire);
  await expect(client.existing(context, new AbortController().signal)).resolves.toEqual(wire);
});

it('accepts the actual public secret-only DTO without fabricating vulnerability identifier counts', async () => {
  const { wire } = await produce('secret');
  expect(wire).not.toHaveProperty('identifierCounts');
  expect(wire.findingCounts?.byCheck.vuln).toBeNull();
  expect(wire.contextSelection).toMatchObject({
    totalFindings: 40,
    selectedFindings: 40,
    omittedFindings: 0,
  });
  expect(summaryReplySchema.parse(wire)).toEqual(wire);
});

describe('complete public summary DTO rejection, never metadata stripping', () => {
  it.each(['findingCount', 'identifierCounts', 'findingCounts', 'coverage', 'contextSelection'] as const)(
    'rejects an incomplete public group missing %s on POST and recovery',
    async (missing) => {
      const { wire, context } = await produce();
      const invalid = { ...wire, [missing]: undefined };
      const client = createSummaryClient(
        scanSession(),
        vi.fn(async () => json(invalid)),
      );
      expect(summaryReplySchema.safeParse(invalid).success).toBe(false);
      await expect(client.summary(context, new AbortController().signal, 'explicit')).rejects.toMatchObject({
        name: 'ZodError',
      });
      await expect(client.existing(context, new AbortController().signal)).rejects.toMatchObject({
        name: 'ZodError',
      });
    },
  );

  it.each([
    'whole-count',
    'severity-count',
    'identifier-count',
    'coverage-count',
    'selection-total',
    'selection-length',
    'selection-omissions',
    'duplicate-selected-id',
    'selection-strategy',
    'uncited-source',
    'unselected-citation',
    'missing-source',
    'duplicate-source',
    'extra-top-level',
    'extra-count',
    'extra-coverage',
    'extra-selection',
    'chat-selection',
  ] as const)('rejects contradictory or unknown metadata: %s', async (invalid) => {
    const { wire } = await produce();
    const selection = wire.contextSelection!;
    const patches: Record<typeof invalid, object> = {
      'whole-count': { findingCount: 39 },
      'severity-count': {
        findingCounts: { ...wire.findingCounts, bySeverity: { ...wire.findingCounts!.bySeverity, LOW: 39 } },
      },
      'identifier-count': { identifierCounts: { cve: 40, debianTemp: 1 } },
      'coverage-count': {
        coverage: { ...wire.coverage, vuln: { ...wire.coverage!.vuln, findingCount: 39 } },
      },
      'selection-total': { contextSelection: { ...selection, totalFindings: 39 } },
      'selection-length': {
        contextSelection: { ...selection, selectedFindingIds: selection.selectedFindingIds.slice(1) },
      },
      'selection-omissions': { contextSelection: { ...selection, omittedFindings: 0 } },
      'duplicate-selected-id': {
        contextSelection: {
          ...selection,
          selectedFindingIds: selection.selectedFindingIds.map(() => selection.selectedFindingIds[0]),
        },
      },
      'selection-strategy': { contextSelection: { ...selection, strategy: 'arbitrary' } },
      'uncited-source': {
        scannerFacts: [{ ...wire.scannerFacts[0], findingId: selection.selectedFindingIds[1] }],
      },
      'unselected-citation': {
        contextSelection: {
          ...selection,
          selectedFindingIds: selection.selectedFindingIds.map((id, index) =>
            index ? id : `vuln-${'e'.repeat(64)}`,
          ),
        },
      },
      'missing-source': { scannerFacts: [] },
      'duplicate-source': { scannerFacts: [wire.scannerFacts[0], wire.scannerFacts[0]] },
      'extra-top-level': { rawOutput: 'PRIVATE_CANARY' },
      'extra-count': { findingCounts: { ...wire.findingCounts, arbitrary: 0 } },
      'extra-coverage': {
        coverage: { ...wire.coverage, vuln: { ...wire.coverage!.vuln, rawEvidence: 'PRIVATE_CANARY' } },
      },
      'extra-selection': { contextSelection: { ...selection, rawEvidence: 'PRIVATE_CANARY' } },
      'chat-selection': {
        contextSelection: { findings: 8, explanations: 0, selectedFindingIds: selection.selectedFindingIds },
      },
    };
    expect(summaryReplySchema.safeParse({ ...wire, ...patches[invalid] }).success).toBe(false);
  });

  it('does not accept public contextSelection attached to an otherwise legacy reply', async () => {
    const { wire } = await produce('legacy');
    expect(
      summaryReplySchema.safeParse({
        ...wire,
        contextSelection: {
          totalFindings: 1,
          selectedFindings: 1,
          omittedFindings: 0,
          strategy: 'all-critical-and-unknown-then-severity',
          selectedFindingIds: [wire.scannerFacts[0].findingId],
        },
      }).success,
    ).toBe(false);
  });
});
