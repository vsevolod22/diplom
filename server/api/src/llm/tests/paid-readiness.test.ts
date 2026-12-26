import assert from 'node:assert/strict';
import test from 'node:test';
import { LlmRuntime } from '../llm-runtime.js';
import { moduleApiReadiness, openAiReadiness } from '../public-readiness.js';

const models = ['gpt-5.4-mini-2026-03-17', 'gpt-5.4-mini', 'gpt-6-luna'] as const;
type Model = (typeof models)[number];
const reads = ['inspect', 'configuration', 'runtime', 'credentialReady', 'policy', 'model'];
const reasons = [
  'configuration-required',
  'environment-key-required',
  'accounting-configuration-required',
  'quota-store-unavailable',
  'history-store-unavailable',
];

function probe(model: Model, mask: number, failAt?: string) {
  const trace: string[] = [];
  const failure = new Error(failAt);
  function read(step: string) {
    trace.push(step);

    if (step === failAt) {
      throw failure;
    }
  }

  const configuration = {
    get policy() {
      read('policy');

      return {
        get model() {
          read('model');

          return model;
        },
      };
    },
  };
  const resolver = {
    inspect() {
      read('inspect');

      return {
        get configuration() {
          read('configuration');

          return mask & 1 ? configuration : null;
        },
        get runtime() {
          read('runtime');

          return mask & 4 ? {} : null;
        },
      };
    },
    credentialReady() {
      read('credentialReady');

      return Boolean(mask & 2);
    },
  };
  const quota = Boolean(mask & 8);
  const history = Boolean(mask & 16);
  const run = () =>
    model === models[0]
      ? openAiReadiness(resolver as unknown as Parameters<typeof openAiReadiness>[0], quota, history)
      : moduleApiReadiness(resolver as unknown as Parameters<typeof moduleApiReadiness>[0], quota, history);

  return { run, trace, failure };
}

// Wire order and literals captured against 0abdc75, independent of production constants.
function expected(model: Model, mask: number) {
  const moduleApi = model !== models[0];

  return {
    status: mask === 31 ? 'locally-configured' : 'setup-required',
    localReady: mask === 31,
    blockers: reasons.filter((_, bit) => !(mask & (1 << bit))),
    credential: mask & 2 ? 'environment-valid' : 'unavailable',
    quota: mask & 8 ? 'available' : 'unavailable',
    history: mask & 16 ? 'available' : 'unavailable',
    accounting: mask & 4 ? 'configured' : 'unavailable',
    ...(moduleApi ? { costBasis: 'moduleapi-server-estimated-configured-rates-not-invoice' } : {}),
    provider: {
      name: moduleApi ? 'ModuleAPI' : 'OpenAI',
      model: mask & 1 ? model : null,
      status: mask & 1 ? 'configured-unprobed' : 'configuration-unavailable',
      liveVerified: false,
      ...(moduleApi
        ? {
            retention: 'unknown',
            operatorApprovedRouting: true,
            zeroDataRetentionVerified: false,
            tariffVerified: false,
          }
        : {}),
    },
    generationVerified: false,
    requiresConsent: true,
    acceptsCredentials: false,
    setupAction: 'operator-server-environment-configuration',
  };
}

for (const model of models) {
  test(`${model}: exact paid readiness DTO and read order for all 32 availability states`, () => {
    for (let mask = 0; mask < 32; mask++) {
      const { run, trace } = probe(model, mask);
      const actual = run();
      const reference = expected(model, mask);
      assert.deepEqual(actual, reference, `mask ${mask}`);
      assert.equal(JSON.stringify(actual), JSON.stringify(reference), `mask ${mask}`);
      assert.deepEqual(trace, mask & 1 ? reads : reads.slice(0, 4), `mask ${mask}`);
    }
  });

  test(`${model}: propagate the original failure and stop at each read`, () => {
    for (const [index, step] of reads.entries()) {
      const { run, trace, failure } = probe(model, 31, step);
      assert.throws(run, (error) => error === failure);
      assert.deepEqual(trace, reads.slice(0, index + 1));
    }
  });
}

test('disabled reports and unselected providers never inspect configuration or credentials', () => {
  const unexpected = () => assert.fail('inactive provider was probed');
  for (const selected of ['openai', 'moduleapi', 'openrouter', 'invalid', undefined]) {
    for (const enabled of [false, true]) {
      let selections = 0;
      const runtime = new LlmRuntime(enabled, {
        environment: () => {
          selections++;

          return { LLM_PROVIDER: selected };
        },
        configuration: unexpected,
        moduleApiConfiguration: unexpected,
        credentialReady: unexpected,
        moduleApiCredentialReady: unexpected,
      });

      if (!enabled || selected !== 'openai') {
        assert.equal(runtime.openAiReadiness(true, true), null);
      }

      if (!enabled || selected !== 'moduleapi') {
        assert.equal(runtime.moduleApiReadiness(true, true), null);
      }

      const paid = selected === 'openai' || selected === 'moduleapi';
      assert.equal(selections, enabled ? (paid ? 1 : 2) : 0);
    }
  }
});
