import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Attempt,
  authorize,
  prepareAcceptance,
  sourceFingerprint,
  SCAN,
  MODEL,
  ORIGIN,
} from './batch27-native-acceptance.mjs';
const sha = 'a'.repeat(64);
const go = () => ({
  coordinatorGO: true,
  origin: ORIGIN,
  scanId: SCAN,
  deploymentId: 'b'.repeat(32),
  sourceFingerprint: sha,
  provider: 'OpenAI',
  model: MODEL,
  monetaryLimit: 'uncapped',
  maxSummary: 1,
  maxChat: 1,
  path: 'fresh-summary',
  preserveHistoricalRows: true,
});
const binding = { scanId: SCAN, digest: 'sha256:' + sha, platform: 'linux/amd64', reportVersion: sha };
const context = {
  ...binding,
  enabled: true,
  epoch: '00000000-0000-4000-8000-000000000001',
  revision: 4,
  policyVersion: sha,
  disclosure: {
    provider: 'OpenAI',
    model: MODEL,
    monetaryLimit: 'uncapped',
    requestBudgetMicros: null,
    userBudgetMicros: null,
    scanBudgetMicros: null,
    costBasis: 'server-estimated-configured-rates-not-invoice',
    retention: 'no-training',
    zeroDataRetentionVerified: false,
  },
};
const history = {
  ...binding,
  epoch: context.epoch,
  revision: 4,
  pending: null,
  decisions: [],
  turns: [1, 2].map((n) => ({ mutationId: String(n), state: 'failed', report: binding })),
};
const readiness = {
  ...binding,
  localReady: true,
  status: 'locally-configured',
  blockers: [],
  provider: {
    name: 'OpenAI',
    model: MODEL,
    status: 'configured-unprobed',
    liveVerified: false,
  },
  credential: 'environment-valid',
  accounting: 'configured',
  history: 'available',
  quota: 'available',
  requiresConsent: true,
  acceptsCredentials: false,
  generationVerified: false,
};
const fixture = () => ({
  scan: { id: SCAN, state: 'completed', vulnerabilityCount: 440 },
  automationOff: true,
  currentConsentVisible: true,
  summaryContext: structuredClone(context),
  chatContext: structuredClone(context),
  readiness,
  history,
});
test('all explicit GO bindings fail closed before adapter/spend; no implicit 404 regeneration', async () => {
  authorize(go(), sha);
  for (const [key, value] of Object.entries({
    coordinatorGO: false,
    origin: 'http://127.0.0.1:8080',
    scanId: 'other',
    deploymentId: '',
    sourceFingerprint: 'c'.repeat(64),
    provider: 'OpenRouter',
    model: 'other',
    monetaryLimit: 'capped',
    maxSummary: 2,
    maxChat: 2,
    path: 'auto',
    preserveHistoricalRows: false,
  })) {
    let calls = 0;
    await assert.rejects(
      prepareAcceptance({
        go: { ...go(), [key]: value },
        source: sha,
        attempt: new Attempt(async () => {
          calls++;
        }),
        io: new Proxy(
          {},
          {
            get() {
              calls++;
              throw Error('adapter');
            },
          },
        ),
      }),
      /SCOPED_GO_REQUIRED/,
    );
    assert.equal(calls, 0);
  }
});
test('synchronous spend prevents concurrent starts/dispatch and failed intent never calls transport', async () => {
  let calls = 0;
  const a = new Attempt(async () => {});
  await a.start(go(), sha);
  await assert.rejects(a.start(go(), sha), /ATTEMPT_SPENT/);
  const results = await Promise.allSettled([
    a.dispatch('summary', async () => ++calls),
    a.dispatch('summary', async () => ++calls),
  ]);
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(calls, 1);
  const b = new Attempt(async (kind) => {
    if (kind === 'summary') {
      throw Error('disk');
    }
  });
  await b.start(go(), sha);
  await assert.rejects(
    b.dispatch('summary', async () => ++calls),
    /NO_RETRY/,
  );
  await assert.rejects(b.dispatch('chat', async () => ++calls));
  assert.equal(calls, 1);
});
for (const failure of ['http404', 'timeout', 'invalid-summary', 'wrong-binding']) {
  test(`failed summary ${failure}: no chat, no reload, no retry`, async () => {
    let chats = 0,
      reloads = 0,
      summaries = 0,
      closes = 0;
    const attempt = new Attempt(async () => {});
    const io = {
      preflight: async () => fixture(),
      summary: async () => {
        summaries++;

        if (['http404', 'timeout'].includes(failure)) {
          throw Error(failure);
        }

        return failure;
      },
      beforeChat: async () => {
        chats++;
      },
      reloadReadOnly: async () => {
        reloads++;
      },
      close: async () => {
        closes++;
      },
    };
    await assert.rejects(
      prepareAcceptance({
        go: go(),
        source: sha,
        attempt,
        io,
        contracts: {
          summary: {
            summaryReplySchema: {
              parse: () => {
                if (failure === 'invalid-summary') {
                  throw Error('invalid');
                }

                return { ...binding, reportVersion: 'wrong' };
              },
            },
          },
        },
      }),
    );
    assert.deepEqual([summaries, chats, reloads, closes], [1, 0, 0, 1]);
    await assert.rejects(
      attempt.dispatch('summary', async () => {
        summaries++;
      }),
    );
    assert.equal(summaries, 1);
  });
}
test('existing-current path 404 stops: zero summary, chat or reload; no fallback', async () => {
  let operations = 0;
  await assert.rejects(
    prepareAcceptance({
      go: { ...go(), path: 'existing-current-summary' },
      source: sha,
      attempt: new Attempt(async () => {}),
      contracts: {},
      io: {
        preflight: async () => fixture(),
        existingSummary: async () => ({ status: 404 }),
        summary: async () => {
          operations++;
        },
        chat: async () => {
          operations++;
        },
        reloadReadOnly: async () => {
          operations++;
        },
        close: async () => {},
      },
    }),
    /NO_REGENERATION/,
  );
  assert.equal(operations, 0);
});
test('preflight scan/consent/policy/readiness/history guards stop before any POST', async () => {
  for (const mutate of [
    (f) => {
      f.scan.vulnerabilityCount = 439;
    },
    (f) => {
      f.automationOff = false;
    },
    (f) => {
      f.currentConsentVisible = false;
    },
    (f) => {
      f.summaryContext.disclosure.model = 'old';
    },
    (f) => {
      f.chatContext.revision = 5;
    },
    (f) => {
      f.history = { ...history, pending: true };
    },
  ]) {
    const f = fixture();
    mutate(f);
    let posts = 0;
    await assert.rejects(
      prepareAcceptance({
        go: go(),
        source: sha,
        attempt: new Attempt(async () => {}),
        contracts: {},
        io: {
          preflight: async () => f,
          summary: async () => {
            posts++;
          },
          close: async () => {},
        },
      }),
      /PREFLIGHT_REFUSED/,
    );
    assert.equal(posts, 0);
  }
});
test('source-only fingerprint is stable and hashes source, not private state', async () => {
  assert.match(await sourceFingerprint(), /^[a-f0-9]{64}$/);
  assert.equal(await sourceFingerprint(), await sourceFingerprint());
});
