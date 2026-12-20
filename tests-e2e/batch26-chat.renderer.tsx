import { createRoot } from 'react-dom/client';
import { QueryClient } from '@tanstack/react-query';
import { ScanChatPanel } from '../src/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { scanSession, transitionScanSession } from '../src/shared/api/auth/scanSession';
import { ChatError, createChatClient } from '../src/shared/api/scans/llmChatClient';
import type { ScanStatus, ScanTransport } from '../src/shared/api/scans/scanTransport';
import '../src/app/styles/index.css';
import '../src/features/scans/scan-a1.css';
import '../src/pages/scans/scan-detail-a1.css';

// Entirely synthetic wire, never requests existing live services or private account state.
const scanId = '00000000-0000-4000-8000-000000000026';
const binding = {
  scanId,
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  reportVersion: 'b'.repeat(64),
};
const turnId = '00000000-0000-4000-8000-000000000027';
const epoch = '00000000-0000-4000-8000-000000000028';
const source = {
  ...binding,
  finding: {
    check: 'secret',
    findingId: 'secret-0-1',
    severity: 'UNKNOWN',
    ruleId: 'rule-0000000000000000',
    line: 1,
    evidenceRef: 'result-0-secret-1',
  },
};
const policy = {
  ...binding,
  epoch,
  revision: 2,
  enabled: true,
  policyVersion: 'c'.repeat(64),
  pending: false,
  limits: { questionBytes: 2048, bodyBytes: 8192 },
  deliveryMode: 'completed-response',
  disclosure: {
    provider: 'OpenRouter',
    model: 'apodex/apodex-1.1-mini:free',
    providers: ['novita/bf16'],
    region: 'global',
    retention: 'no-storage',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    requestBudgetUsd: 0,
    freeOnly: true,
    maxPrice: { prompt: 0, completion: 0, request: 0 },
    data: 'Sanitized scanner findings and coverage; no raw evidence or credentials.',
    sentData:
      'Cleaned question, all user history/accepted decisions and selected findings with complete coverage.',
    localRetention:
      'Durable owner+scan history until separately authorized operator lifecycle; capacity can refuse; context cache only, not output cache.',
  },
};
const head = {
  ...binding,
  epoch,
  revision: 2,
  turns: [
    {
      id: turnId,
      mutationId: '00000000-0000-4000-8000-000000000029',
      state: 'failed',
      question: 'Как проверить синтетическую находку?',
      report: binding,
      createdAt: 0,
    },
    {
      id: '00000000-0000-4000-8000-000000000030',
      mutationId: '00000000-0000-4000-8000-000000000031',
      state: 'completed',
      question: 'Где синтетический источник?',
      report: binding,
      createdAt: 0,
      reply: {
        ...binding,
        kind: 'hypothesis',
        text: 'Проверьте исходную находку в отчёте.',
        sources: [source],
      },
    },
  ],
  decisions: [],
  pending: null,
  retention:
    'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
};
const qc = new QueryClient();
transitionScanSession('batch26-synthetic-browser', qc, true);
let held = false,
  release: (() => void) | undefined,
  error: string | null = null,
  posts = 0,
  gets = 0;
const fetcher: typeof fetch = async (path, init) => {
  if (init?.method === 'POST') {
    posts++;
    throw Error('SYNTHETIC_POST_FORBIDDEN');
  }

  gets++;

  if (held) {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  }

  if (error) {
    throw new ChatError(error);
  }

  const p = String(path);
  const value = p.endsWith('/chat/context')
    ? policy
    : p.endsWith('/history')
      ? head
      : p.endsWith('/chat/usage')
        ? { ...binding, available: false, reason: 'unavailable' }
        : null;

  if (!value) {
    throw Error('UNEXPECTED_SYNTHETIC_ENDPOINT');
  }

  return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
};
const client = createChatClient(scanSession(), fetcher);
const transport = {
  results: async () => ({
    findings: [
      { findingId: 'secret-0-1', category: 'secret', ruleId: 'rule-0000000000000000', severity: 'unknown' },
    ],
    nextCursor: null,
    coverage: [{ check: 'Secrets', status: 'checked', findingCount: 1 }],
  }),
} as unknown as ScanTransport;
const status: ScanStatus = {
  scanId,
  digest: binding.digest,
  platform: 'linux/amd64',
  state: 'completed',
  checks: ['secret'],
  perCheck: { secret: { check: 'secret', coverage: 'image', outcome: 'checked', findingCount: 1 } },
};
Object.assign(window, {
  batch26: {
    hold: () => {
      held = true;
    },
    resume: () => {
      held = false;
      release?.();
    },
    fail: (code: string) => {
      error = code;
      held = false;
      release?.();
    },
    counts: () => ({ posts, gets }),
    newOwner: () => transitionScanSession('batch26-other-owner', qc),
  },
});
createRoot(document.getElementById('root')!).render(
  <main style={{ maxWidth: 960, margin: '0 auto', padding: 12, minWidth: 0 }}>
    <h1 style={{ fontSize: 20 }}>SYNTHETIC · Batch26 chat UI</h1>
    <ScanChatPanel status={status} transport={transport} client={client} />
  </main>,
);
