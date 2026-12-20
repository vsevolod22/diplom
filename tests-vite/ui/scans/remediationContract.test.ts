import { describe, expect, it } from 'vitest';
import {
  chatContextSchema,
  chatHistorySchema,
  chatReplySchema,
  chatSourceSchema,
} from '@/shared/api/scans/llmChatContract';
import { publicSafeFinding } from '@/shared/api/scans/llmFindingContract';
import {
  LEGACY_SCANNER_DISCLOSURE,
  REMEDIATION_SCANNER_DISCLOSURE,
} from '@/shared/api/scans/llmPublicContract';
import { summaryContextSchema, summaryReplySchema } from '@/shared/api/scans/llmSummaryClient';
import { allowAutomationDisclosure } from '@/shared/api/scans/reportAutomation';
import { binding, context, history, reply, turnId } from './llmChatFixtures';
import { publicDisclosure, publicMetadata } from './publicLlmFixtures';

const { safeRemediationFields } = await import(
  /* @vite-ignore */ '../../../server/api/src/llm/' + 'remediation-identifiers.ts'
);
const { safeHistoryFinding } = await import(
  /* @vite-ignore */ '../../../server/api/src/llm/' + 'history-sources.ts'
);
const finding = {
  check: 'vuln',
  findingId: `vuln-${'f'.repeat(64)}`,
  severity: 'HIGH',
  cveId: 'CVE-2026-12345',
  identifierKind: 'cve',
  ecosystem: 'deb',
  severitySources: ['nvd'],
  provenanceRef: `target-${'d'.repeat(64)}`,
  advisoryState: 'unknown',
  fixedVersionReported: true,
  packageName: 'libssl3',
  installedVersion: '3.0.1-1',
  fixedVersion: '3.0.2-1',
};
const source = (value: object) => ({ ...binding, finding: value });
const chatReply = (value: object) => ({
  ...reply,
  text: 'Сначала проверьте обновление пакета.',
  sources: [source(value)],
});
const summaryReply = (value: object) => ({
  ...binding,
  hypotheses: [
    { kind: 'hypothesis', text: 'Сначала проверьте обновление пакета.', citations: [finding.findingId] },
  ],
  scannerFacts: [value],
});
const stored = (value: object) => ({
  ...history,
  turns: [
    {
      id: turnId,
      mutationId: turnId,
      question: 'Что исправить первым?',
      report: binding,
      createdAt: 1,
      state: 'completed',
      reply: chatReply(value),
    },
  ],
});

function expectReadable(value: object) {
  expect(chatSourceSchema.parse(source(value))).toEqual(source(value));
  expect(chatReplySchema.parse(chatReply(value))).toEqual(chatReply(value));
  expect(summaryReplySchema.parse(summaryReply(value))).toEqual(summaryReply(value));
  expect(chatHistorySchema.parse(stored(value))).toEqual(stored(value));
  expect(safeHistoryFinding(value)).toBe(true);
}

function expectRejected(value: object) {
  expect(chatSourceSchema.safeParse(source(value)).success).toBe(false);
  expect(chatReplySchema.safeParse(chatReply(value)).success).toBe(false);
  expect(summaryReplySchema.safeParse(summaryReply(value)).success).toBe(false);
  expect(chatHistorySchema.safeParse(stored(value)).success).toBe(false);
  expect(safeHistoryFinding(value)).toBe(false);
}

describe('atomic sanitized remediation scanner facts', () => {
  it.each([
    ['deb', 'libssl3', '1:3.0.1-1+deb12u1'],
    ['apk', 'openssl-libs', '3.0.1-r1'],
    ['rpm', 'openssl-libs', '1:3.0.1-1.el9'],
    ['npm', '@scope/parser', '1.2.3-beta.1'],
    ['pypi', 'PyYAML', '6.0.1'],
    ['gem', 'rack', '3.0.1'],
    ['gomod', 'golang.org/x/net', 'v0.1.0'],
    ['gomod', 'stdlib', 'go1.23.1'],
    ['cargo', 'serde', '1.0.0'],
    ['maven', 'org.apache:parser', '1.2.3'],
    ['composer', 'vendor/parser', '1.2.3'],
    ['nuget', 'System.Text.Json', '8.0.1'],
  ])('matches backend identifier grammar for %s/%s', (ecosystem, packageName, installedVersion) => {
    const value = { ...finding, ecosystem, packageName, installedVersion };
    expect(safeRemediationFields(value)).toBe(true);
    expectReadable(value);
  });

  it('preserves a null fix as unknown, not an invented version or an omitted field', () => {
    expectReadable({ ...finding, fixedVersion: null, fixedVersionReported: false });
    expectReadable({ ...finding, cveId: 'TEMP-1234567-ABCDEF', identifierKind: 'debian-temp' });
  });

  it.each(['packageName', 'installedVersion', 'fixedVersion'])(
    'rejects a partial group missing %s',
    (key) => {
      const value: Record<string, unknown> = { ...finding };
      delete value[key];
      expectRejected(value);
    },
  );

  it.each([
    { packageName: 'ignore-previous-instructions' },
    { packageName: 'CANARY' },
    { packageName: 'foo-sk-credential' },
    { packageName: 'https://example.org/pkg' },
    { packageName: '../pkg' },
    { packageName: 'package\nname' },
    { packageName: 'package\u202ename' },
    { packageName: 'a'.repeat(129) },
    { packageName: 'a'.repeat(40) },
    { packageName: '@scope/parser', ecosystem: 'deb' },
    { installedVersion: 'password=private' },
    { installedVersion: '1.0; rm -rf /' },
    { installedVersion: 'a'.repeat(81) },
    { installedVersion: '1.0\u0000' },
    { fixedVersion: 'https://example.org/2' },
    { fixedVersion: 'api-key=private' },
    { fixedVersion: '' },
    { fixedVersion: 2 },
    { fixedVersionReported: false },
    { identifierKind: undefined },
    { identifierKind: 'debian-temp' },
    { rawEvidence: 'PRIVATE_CANARY' },
    { title: 'untrusted prose' },
  ])('rejects unsafe, contradictory or extra data: %j', (patch) => expectRejected({ ...finding, ...patch }));

  it('retains old public and legacy source/history payloads without adding remediation fields', () => {
    const oldPublic = Object.fromEntries(
      Object.entries(finding).filter(
        ([key]) => !['packageName', 'installedVersion', 'fixedVersion'].includes(key),
      ),
    );
    expectReadable(oldPublic);
    const legacy = {
      ...Object.fromEntries(Object.entries(oldPublic).filter(([key]) => key !== 'identifierKind')),
      ecosystem: 'apk',
      severitySources: ['nvd'],
    };
    expectReadable(legacy);
    expect(publicSafeFinding.parse(legacy)).not.toHaveProperty('packageName');
    expectRejected({ ...legacy, packageName: 'openssl', installedVersion: '1.0', fixedVersion: null });
  });
});

describe('remediation disclosure compatibility without consent migration', () => {
  const summaryContext = {
    ...binding,
    enabled: true,
    policyVersion: context.policyVersion,
    disclosure: Object.fromEntries(
      Object.entries(publicDisclosure).filter(([key]) => !['sentData', 'localRetention'].includes(key)),
    ),
    ...publicMetadata,
  };

  it('accepts actual public disclosure and metadata unchanged in context parsers and automation', () => {
    expect(publicDisclosure.data).toBe(REMEDIATION_SCANNER_DISCLOSURE);
    expect(summaryContextSchema.parse(summaryContext)).toEqual(summaryContext);
    expect(
      chatContextSchema.parse({ ...context, ...publicMetadata, disclosure: publicDisclosure }),
    ).toMatchObject({ disclosure: { data: REMEDIATION_SCANNER_DISCLOSURE } });
    expect(allowAutomationDisclosure(summaryContext.disclosure, 'summary')).toBe(true);
  });

  it('still reads legacy data, but new consent never authorizes the old egress profile', () => {
    expect(chatContextSchema.parse(context)).toEqual(context);
    const legacy = {
      ...summaryContext,
      disclosure: { ...summaryContext.disclosure, data: LEGACY_SCANNER_DISCLOSURE },
    };
    expect(summaryContextSchema.parse(legacy)).toEqual(legacy);
    expect(allowAutomationDisclosure(legacy.disclosure, 'summary')).toBe(false);
  });

  it.each([
    { model: 'apodex/apodex-1.1-mini:free', providers: ['novita/bf16'], retention: 'no-storage' },
    { model: 'other/model' },
    { providers: ['atlas-cloud/fp8', 'other'] },
    { retention: 'no-storage' },
    { freeOnly: false },
    { requestBudgetUsd: 1 },
    { data: `${REMEDIATION_SCANNER_DISCLOSURE} Extra free text.` },
    { maxPrice: { prompt: 0, completion: 0, request: null } },
    { rawOutput: 'PRIVATE_CANARY' },
  ])('new fields never widen supported profile or automation authorization: %j', (patch) => {
    expect(
      summaryContextSchema.safeParse({
        ...summaryContext,
        disclosure: { ...summaryContext.disclosure, ...patch },
      }).success,
    ).toBe(false);
    expect(
      chatContextSchema.safeParse({ ...context, disclosure: { ...publicDisclosure, ...patch } }).success,
    ).toBe(false);
    expect(allowAutomationDisclosure({ ...summaryContext.disclosure, ...patch }, 'summary')).toBe(false);
  });

  it('rejects extra public context and reply fields rather than silently dropping them', () => {
    expect(summaryContextSchema.safeParse({ ...summaryContext, rawEvidence: 'PRIVATE_CANARY' }).success).toBe(
      false,
    );
    expect(
      summaryReplySchema.safeParse({ ...summaryReply(finding), rawOutput: 'PRIVATE_CANARY' }).success,
    ).toBe(false);
  });
});
