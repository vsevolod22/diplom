import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import {
  chatContextSchema,
  chatReadinessSchema,
  chatResultSchema,
  PUBLIC_CHAT_SENT_DATA,
} from '@/shared/api/scans/llmChatContract';
import { binding, context, epoch, history, json, receipt, reply, turnId } from './llmChatFixtures';
import {
  publicDisclosure,
  publicMetadata,
  publicPolicy,
  readinessWire,
  unknownPublicMetadata,
} from './publicLlmFixtures';

// Invoke the actual context producer, with in-memory seams only. No auth/store/key/network side effects.
vi.mock('../../../server/api/src/auth/auth.store.js', () => ({ AuthStore: class {} }));
vi.mock('../../../server/api/src/auth/auth.controller.js', () => ({
  originForRequest: vi.fn(),
  tokenFrom: () => 'synthetic-cookie',
}));
vi.mock('../../../server/api/src/llm/browser-identity.js', () => ({
  browserIdentity: () => ({ subject: 'alice', scope: ['scan:list'] }),
}));
vi.mock('../../../server/api/src/llm/history-runtime.js', () => ({ HistoryRuntime: class {} }));
vi.mock('../../../server/api/src/llm/history-ingress.js', () => ({ historyBodyParsed: vi.fn() }));
const { HistoryService } = await import(
  /* @vite-ignore */ '../../../server/api/src/llm/' + 'history.service.ts'
);

beforeEach(() => transitionScanSession('alice', new QueryClient(), true));
function prepareContext(metadata: object = publicMetadata, policy: unknown = publicPolicy) {
  const session = { subject: 'alice' };
  const auth = {
    sessionForToken: (token: string) => (token === 'synthetic-cookie' ? session : null),
    guardSession: vi.fn((snapshot: unknown, action: () => unknown) => {
      expect(snapshot).toBe(session);

      return action();
    }),
  };
  const report = { ...binding, profile: 'public-hub-amd64-v1', ...metadata };
  const read = vi.fn(() => report);
  const store = {
    readSnapshot: vi.fn(() => history),
    guardHead: vi.fn((_owner: string, _id: string, _epoch: string, _revision: number, publish: () => void) =>
      publish(),
    ),
  };
  const service = new HistoryService(
    auth,
    { read },
    { policy: () => policy },
    {},
    () => {
      throw new Error('A context read must not acquire a generation slot');
    },
    'http://127.0.0.1:8081',
    { readStore: () => store },
  );
  const result = service.context({ headers: {}, socket: {} }, binding.scanId);
  expect(auth.guardSession).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith(
    { subject: 'alice', scope: ['scan:list', 'scan:read'] },
    binding.scanId,
    100,
  );
  expect(store.readSnapshot).toHaveBeenCalledWith('alice', binding.scanId, undefined);

  return { result, read, report, auth, store };
}

function backendContext(metadata?: object, policy?: unknown) {
  const { result, read, auth, store } = prepareContext(metadata, policy);
  const publish = vi.fn();
  result.write(publish);
  expect(auth.guardSession).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledTimes(2);
  expect(store.guardHead).toHaveBeenCalledWith(
    'alice',
    binding.scanId,
    epoch,
    history.revision,
    publish,
    undefined,
  );
  expect(publish).toHaveBeenCalledTimes(1);

  return result.value;
}

it('does not publish the prepared context after the saved report changes', () => {
  const { result, read, report, store } = prepareContext();
  read.mockReturnValueOnce({ ...report, reportVersion: 'd'.repeat(64) });
  const publish = vi.fn();
  expect(() => result.write(publish)).toThrow(
    expect.objectContaining({
      response: { errorCode: 'LLM_STALE_REPORT' },
    }),
  );
  expect(store.guardHead).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

it('preserves the history conflict without publishing when the revision changes before write', async () => {
  const { historyConflict } = await import(
    /* @vite-ignore */ '../../../server/api/src/llm/' + 'history-contract.ts'
  );
  const { result, store } = prepareContext();
  const currentRevision = history.revision + 1;
  store.guardHead.mockImplementationOnce((_owner, _id, _epoch, revision, publish) => {
    if (revision !== currentRevision) {
      historyConflict();
    }

    publish();
  });
  const publish = vi.fn();
  const write = vi.fn(() => result.write(publish));
  expect(write).toThrow(
    expect.objectContaining({ status: 409, response: { errorCode: 'LLM_HISTORY_CONFLICT' } }),
  );
  expect(store.guardHead).toHaveBeenCalledTimes(1);
  expect(store.guardHead).toHaveBeenCalledWith(
    'alice',
    binding.scanId,
    epoch,
    history.revision,
    publish,
    undefined,
  );
  expect(write.mock.results[0].value).toBe(store.guardHead.mock.results[0].value);
  expect(publish).not.toHaveBeenCalled();
});

it('accepts the actual HistoryService.context public wire via the real cookie client: Dots/Atlas/no-training, complete counts and saved coverage', async () => {
  const wire = backendContext();
  const fetcher = vi.fn(async () => json(wire));
  const client = createChatClient(scanSession(), fetcher);
  const result = await client.context(binding.scanId, new AbortController().signal);
  expect(result).toMatchObject({
    ...publicMetadata,
    requiresSavedConsent: true,
    disclosure: { ...publicDisclosure, sentData: PUBLIC_CHAT_SENT_DATA },
  });
  expect(result.policyVersion).toMatch(/^[a-f0-9]{64}$/);
  expect(result.policyVersion).not.toEqual(publicPolicy.version);
  expect(result.disclosure?.model).toBe('dots-studio/dots-3-note-preview:free');

  if (result.disclosure?.provider !== 'OpenRouter') {
    throw new Error('Expected OpenRouter wire');
  }

  expect(result.disclosure.providers).toEqual(['atlas-cloud/fp8']);
  expect(result.disclosure?.retention).toBe('no-training');
  expect(fetcher.mock.calls).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledWith(
    `/api/v1/browser/scans/${binding.scanId}/llm/chat/context`,
    expect.objectContaining({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      body: undefined,
      headers: undefined,
    }),
  );
  expect(chatContextSchema.parse(wire)).toEqual(wire);
});

it('consumes the server policy hash for the full disclosure, not the provider runtime version', () => {
  const first = chatContextSchema.parse(backendContext());
  const other = chatContextSchema.parse(
    backendContext(publicMetadata, {
      ...publicPolicy,
      model: 'apodex/apodex-1.1-mini:free',
      providers: ['novita/bf16'],
      retention: 'no-storage',
    }),
  );
  expect(chatContextSchema.parse(backendContext()).policyVersion).toBe(first.policyVersion);
  expect(other.policyVersion).not.toBe(first.policyVersion);
});

it('accepts only the two exact approved pairs, never mixed pairs, extra providers, paid caps or arbitrary profiles', () => {
  for (const [model, providers, retention] of [
    ['dots-studio/dots-3-note-preview:free', ['atlas-cloud/fp8'], 'no-training'],
    ['apodex/apodex-1.1-mini:free', ['novita/bf16'], 'no-storage'],
  ] as const) {
    const wire = backendContext(publicMetadata, { ...publicPolicy, model, providers, retention });
    expect(chatContextSchema.safeParse(wire).success).toBe(true);
  }
  for (const patch of [
    { providers: ['novita/bf16'] },
    { model: 'apodex/apodex-1.1-mini:free' },
    { providers: ['atlas-cloud/fp8', 'novita/bf16'] },
    { model: 'nvidia/nemotron-3.5-super-vl:free', providers: ['nvidia'], retention: 'no-training' },
    { providers: ['phala'] },
    { model: 'xingchen-agi/xing4.0-29b-a4b:free', providers: ['phala'], retention: 'no-storage' },
    { retention: 'no-storage' },
    { model: 'openrouter/free' },
    { maxPrice: { prompt: 1, completion: 0, request: 0 } },
    { freeOnly: false },
  ]) {
    expect(
      chatContextSchema.safeParse({
        ...backendContext(),
        disclosure: { ...publicDisclosure, sentData: PUBLIC_CHAT_SENT_DATA, ...patch },
      }).success,
    ).toBe(false);
  }
});

it('strictly validates public metadata on both context and default JSON chatResult, including selected-vs-whole counts', () => {
  const wire = backendContext();
  const response = {
    ...binding,
    epoch,
    revision: 2,
    turnId,
    deliveryMode: 'completed-response',
    reply: {
      ...reply,
      sources: [
        {
          ...binding,
          finding: {
            check: 'vuln',
            findingId: `vuln-${'f'.repeat(64)}`,
            cveId: 'TEMP-1234567-ABCDEF',
            identifierKind: 'debian-temp',
            ecosystem: 'deb',
            severity: 'UNKNOWN',
            severitySources: ['debian'],
            provenanceRef: `target-${'d'.repeat(64)}`,
            fixedVersionReported: false,
            advisoryState: 'unknown',
          },
        },
      ],
    },
    usage: receipt,
    ...publicMetadata,
    contextSelection: {
      findings: 51,
      explanations: 0,
      selectedFindingIds: [`vuln-${'f'.repeat(64)}`],
    },
  };
  expect(chatResultSchema.parse(response)).toEqual(response);
  expect(
    chatResultSchema.safeParse({
      ...response,
      findingCount: undefined,
      findingCounts: undefined,
      identifierCounts: undefined,
      coverage: undefined,
      contextSelection: undefined,
    }).success,
  ).toBe(false);
  for (const patch of [
    { findingCount: 51 },
    { findingCounts: undefined },
    { coverage: undefined },
    { identifierCounts: undefined },
    { identifierCounts: { cve: 52, debianTemp: 1 } },
    { rawEvidence: 'PRIVATE_CANARY' },
    {
      findingCounts: {
        ...publicMetadata.findingCounts,
        bySeverity: { ...publicMetadata.findingCounts.bySeverity, UNKNOWN: 51 },
      },
    },
    {
      coverage: {
        ...publicMetadata.coverage,
        vuln: { ...publicMetadata.coverage.vuln, rawOutput: 'PRIVATE_CANARY' },
      },
    },
  ]) {
    expect(chatContextSchema.safeParse({ ...wire, ...patch }).success).toBe(false);
    expect(chatResultSchema.safeParse({ ...response, ...patch }).success).toBe(false);
  }
  for (const contextSelection of [
    undefined,
    { findings: 52, explanations: 0, selectedFindingIds: [`vuln-${'f'.repeat(64)}`] },
    { findings: 51, explanations: 0, selectedFindingIds: ['secret-999-999'] },
  ]) {
    expect(chatResultSchema.safeParse({ ...response, contextSelection }).success).toBe(false);
  }
});

it('keeps public unknown coverage distinct from checked zero, and accepts history context when generation policy is absent', () => {
  const unknownWire = backendContext(unknownPublicMetadata, null);
  expect(chatContextSchema.parse(unknownWire)).toMatchObject({
    enabled: false,
    disclosure: null,
    findingCount: 0,
    coverage: { vuln: { outcome: 'unknown' } },
  });
  expect(
    chatContextSchema.safeParse({ ...unknownWire, identifierCounts: { cve: 0, debianTemp: 0 } }).success,
  ).toBe(false);
  expect(chatContextSchema.safeParse(context).success).toBe(true);
});

it('parses the actual backend readiness without claiming provider verification, and rejects secret/contradictory fields', async () => {
  const wire = readinessWire('missing');
  const fetcher = vi.fn(async () => json(wire));
  const result = await createChatClient(scanSession(), fetcher).readiness(
    binding.scanId,
    new AbortController().signal,
  );
  expect(result).toMatchObject({
    localReady: false,
    generationVerified: false,
    blockers: ['public-key-required'],
    acceptsCredentials: false,
  });
  for (const patch of [
    { generationVerified: true },
    { localReady: true },
    { credential: 'metadata-valid' },
    { blockers: [] },
    { apiKey: 'PRIVATE_CANARY' },
    { provider: { ...wire.provider, liveVerified: true } },
  ]) {
    expect(chatReadinessSchema.safeParse({ ...wire, ...patch }).success).toBe(false);
  }
  expect(chatReadinessSchema.safeParse(readinessWire()).success).toBe(true);
});
