import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { EventEmitter, getEventListeners } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { syncBuiltinESMExports } from 'node:module';
import { setImmediate as immediate } from 'node:timers/promises';
import {
  CEILINGS,
  FREE_MODEL,
  FREE_PROVIDER,
  PUBLIC_FREE_MODEL,
  PUBLIC_FREE_PROVIDER,
  policyFromEnvironment,
} from '../policy.js';
import {
  makeOpenRouterTransport,
  openRouterTransport,
  openRouterTransportForPolicy,
} from '../openrouter-transport.js';
import { OPENROUTER_ENDPOINT, OpenRouterProvider } from '../openrouter-provider.js';
import { diagnostic } from '../provider-diagnostic.js';
import { LlmRuntime, LlmService } from '../llm.service.js';
import { ReportReader } from '../report-context.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { fakeKey, fixtureEnv, fixtureReport } from './fixtures.js';

const publicEnv = {
  ...fixtureEnv,
  LLM_FREE_ONLY: 'true',
  LLM_MODEL: PUBLIC_FREE_MODEL,
  LLM_PROVIDER_ALLOWLIST: PUBLIC_FREE_PROVIDER,
  LLM_RETENTION: 'no-training',
  LLM_REQUEST_BUDGET_USD: '0',
  LLM_INPUT_PRICE_PER_MILLION_USD: '0',
  LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
  LLM_REQUEST_PRICE_USD: '0',
  LLM_TIMEOUT_MS: '90000',
  LLM_OUTPUT_TOKENS: '2048',
};
const publicPolicy = policyFromEnvironment(publicEnv)!;
const legacyPolicy = policyFromEnvironment({ ...fixtureEnv, LLM_TIMEOUT_MS: '30000' })!;
const legacyFreePolicy = policyFromEnvironment({
  ...publicEnv,
  LLM_MODEL: FREE_MODEL,
  LLM_PROVIDER_ALLOWLIST: FREE_PROVIDER,
  LLM_RETENTION: 'no-storage',
  LLM_TIMEOUT_MS: '30000',
})!;
const options = (signal: AbortSignal): RequestInit => ({
  method: 'POST',
  redirect: 'error',
  body: '{}',
  signal,
  headers: {
    authorization: `Bearer ${fakeKey}`,
    'content-type': 'application/json',
    accept: 'application/json',
  },
});

// No sockets/DNS/TLS/network: only the real transport's event handlers and timers.
function network(t: TestContext) {
  class Resource extends EventEmitter {
    destroyed = false;
    timeout = 0;
    setTimeout(ms: number, callback?: () => void) {
      this.timeout = ms;

      if (callback) {
        this.on('timeout', callback);
      }

      return this;
    }
    destroy() {
      this.destroyed = true;
    }
    end() {}
  }
  const tunnel = new Resource(),
    socket = new Resource(),
    secure = new Resource(),
    request = new Resource(),
    result = new Resource();
  let posts = 0,
    connects = 0,
    respond!: (response: Resource) => void;
  t.mock.method(http, 'request', ((config: http.RequestOptions) => {
    connects++;
    assert.equal(config.timeout, 5000);
    assert.equal(config.path, 'openrouter.ai:443');

    return tunnel;
  }) as unknown as typeof http.request);
  t.mock.method(tls, 'connect', ((config: tls.ConnectionOptions) => {
    assert.equal(config.servername, 'openrouter.ai');
    assert.equal(config.rejectUnauthorized, true);

    return secure;
  }) as typeof tls.connect);
  t.mock.method(https, 'request', ((config: https.RequestOptions, callback: (response: Resource) => void) => {
    posts++;
    request.timeout = config.timeout!;
    respond = callback;

    return request;
  }) as unknown as typeof https.request);
  // The transport uses named builtin imports; synchronize these test-only replacements.
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const connected = () => tunnel.emit('connect', { statusCode: 200 }, socket, Buffer.alloc(0));
  const authenticated = () => secure.emit('secureConnect');
  const headers = () => {
    Object.assign(result, { statusCode: 200, headers: { 'content-type': 'application/json' } });
    respond(result);
  };

  return {
    tunnel,
    socket,
    secure,
    request,
    result,
    connected,
    authenticated,
    headers,
    posts: () => posts,
    connects: () => connects,
    assertClosed: async () => {
      await immediate();
      for (const r of [tunnel, socket, secure, request]) {
        assert.equal(r.destroyed, true);
      }
    },
  };
}

test('only exact validated zero-price Dots3/Atlas no-training admits 90s; legacy/fixture/paid ceilings remain 30s', () => {
  assert.equal(CEILINGS.timeoutMs, 30_000);
  assert.equal(publicPolicy.timeoutMs, 90_000);
  assert.equal(publicPolicy.outputTokens, 2048);
  for (const value of ['1', '30000', '30001', '90000']) {
    assert.ok(policyFromEnvironment({ ...publicEnv, LLM_TIMEOUT_MS: value }));
  }
  for (const value of ['90001', '0', '-1', 'Infinity', 'NaN', '90000.1']) {
    assert.equal(policyFromEnvironment({ ...publicEnv, LLM_TIMEOUT_MS: value }), null);
  }
  for (const base of [
    fixtureEnv,
    {
      ...publicEnv,
      LLM_MODEL: FREE_MODEL,
      LLM_PROVIDER_ALLOWLIST: FREE_PROVIDER,
      LLM_RETENTION: 'no-storage',
    },
  ]) {
    assert.ok(policyFromEnvironment({ ...base, LLM_TIMEOUT_MS: '30000' }));
    for (const value of ['30001', '90000']) {
      assert.equal(policyFromEnvironment({ ...base, LLM_TIMEOUT_MS: value }), null);
    }
  }
  for (const patch of [
    { LLM_PROVIDER_ALLOWLIST: 'atlas-cloud/fp8,novita/bf16' },
    { LLM_PROVIDER_ALLOWLIST: FREE_PROVIDER },
    { LLM_RETENTION: 'no-storage' },
    { LLM_FREE_ONLY: 'false' },
    { LLM_REQUEST_PRICE_USD: '0.01' },
    { LLM_MODEL: PUBLIC_FREE_MODEL.replace(':free', '') },
    { LLM_OUTPUT_TOKENS: '4097' },
    { LLM_MODEL: 'nvidia/nemotron-3.5-super-vl:free', LLM_PROVIDER_ALLOWLIST: 'nvidia' },
  ]) {
    assert.equal(policyFromEnvironment({ ...publicEnv, ...patch }), null);
  }
  assert.equal(new LlmRuntime(true).policy(publicEnv)?.timeoutMs, 90_000);
  assert.equal(new LlmRuntime().policy(publicEnv), null);
  assert.equal(new LlmRuntime().policy({ ...publicEnv, LLM_TIMEOUT_MS: '30000' })?.timeoutMs, 30_000);
  assert.equal(openRouterTransportForPolicy(legacyPolicy), openRouterTransport);
  assert.equal(openRouterTransportForPolicy(legacyFreePolicy), openRouterTransport);
  assert.notEqual(openRouterTransportForPolicy(publicPolicy), openRouterTransport);
  // Legacy runtime never selects the extended public tunnel, even with an explicit Dots3 policy.
  const legacy = new LlmRuntime().provider({
    ...publicEnv,
    LLM_TIMEOUT_MS: '30000',
    OPENROUTER_API_KEY: fakeKey,
  });
  assert.equal((legacy as unknown as { transport: typeof fetch }).transport, openRouterTransport);
});

for (const phase of ['headers', 'body'] as const) {
  for (const outcome of ['deadline', 'caller', 'success'] as const) {
    test(`public transport ${phase}/${outcome}: no 10s/30s cutoff, absolute 90s, cleanup and one send`, async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const n = network(t),
        controller = new AbortController();
      const transport = makeOpenRouterTransport({ host: 'synthetic.invalid', port: 8080 }, publicPolicy);
      let settled = false;
      const pending = transport(OPENROUTER_ENDPOINT, options(controller.signal));
      void pending.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      n.connected();
      assert.equal(n.socket.timeout, 0);
      assert.equal(n.secure.timeout, 10_000);
      n.authenticated();
      assert.equal(n.secure.timeout, 95_000);
      assert.equal(n.request.timeout, 95_000);

      if (phase === 'body') {
        n.headers();
      }

      t.mock.timers.tick(30_001);
      await Promise.resolve();
      assert.equal(settled, false);
      t.mock.timers.tick(59_998);
      await Promise.resolve();
      assert.equal(settled, false);

      if (outcome === 'success') {
        if (phase === 'headers') {
          n.headers();
        }

        n.result.emit('data', Buffer.from('{}'));
        n.result.emit('end');
        assert.equal(await (await pending).text(), '{}');
      } else {
        const rejected = assert.rejects(pending, (error) => {
          assert.deepEqual(
            diagnostic(error),
            outcome === 'deadline'
              ? { phase: 'deadline', reason: 'timeout' }
              : { phase: 'caller_abort', reason: 'aborted' },
          );

          return true;
        });

        if (outcome === 'deadline') {
          t.mock.timers.tick(1);
        } else {
          controller.abort();
        }

        await rejected;
      }

      assert.equal(n.connects(), 1);
      assert.equal(n.posts(), 1);
      assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
      await n.assertClosed();

      if (phase === 'body' || outcome === 'success') {
        assert.equal(n.result.destroyed, true);
      }

      t.mock.timers.tick(100_000);
      assert.equal(n.posts(), 1);
    });
  }
}

for (const phase of ['connect', 'tls', 'headers', 'body'] as const) {
  test(`transport absolute/phase deadline includes ${phase}, not a resettable response budget`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const n = network(t),
      controller = new AbortController();
    const pending = makeOpenRouterTransport({ host: 'synthetic.invalid', port: 8080 }, publicPolicy)(
      OPENROUTER_ENDPOINT,
      options(controller.signal),
    );
    const rejected = assert.rejects(pending, (error) => {
      assert.deepEqual(diagnostic(error), {
        phase: phase === 'connect' || phase === 'tls' ? phase : 'deadline',
        reason: 'timeout',
      });

      return true;
    });
    t.mock.timers.tick(4999);

    if (phase !== 'connect') {
      n.connected();
      t.mock.timers.tick(9999);

      if (phase !== 'tls') {
        n.authenticated();

        if (phase === 'body') {
          n.headers();
        }
      }
    }

    t.mock.timers.tick(phase === 'connect' || phase === 'tls' ? 1 : 90_000 - 14_998);
    await rejected;
    await immediate();
    assert.equal(n.tunnel.destroyed, true);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    assert.equal(n.posts(), phase === 'connect' || phase === 'tls' ? 0 : 1);
  });
}

for (const policy of [undefined, legacyPolicy, legacyFreePolicy]) {
  test(`legacy transport retains 30s absolute and 10s response idle (${policy?.model ?? 'default'})`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const n = network(t),
      controller = new AbortController();
    const pending = makeOpenRouterTransport({ host: 'synthetic.invalid', port: 8080 }, policy)(
      OPENROUTER_ENDPOINT,
      options(controller.signal),
    );
    const rejected = assert.rejects(pending, (error) => {
      assert.deepEqual(diagnostic(error), { phase: 'deadline', reason: 'timeout' });

      return true;
    });
    n.connected();
    n.authenticated();
    assert.equal(n.secure.timeout, 10_000);
    assert.equal(n.request.timeout, 10_000);
    t.mock.timers.tick(29_999);
    await Promise.resolve();
    assert.equal(n.request.destroyed, false);
    t.mock.timers.tick(1);
    await rejected;
    await n.assertClosed();
  });
}

for (const phase of ['headers', 'body'] as const) {
  for (const outcome of ['deadline', 'caller'] as const) {
    test(`adapter public ${phase}/${outcome}: policy deadline covers fetch and streamed body, releases listeners/reader`, async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      let signal!: AbortSignal,
        cancelled = 0,
        calls = 0;
      const transport = (async (_url, init) => {
        calls++;
        signal = init!.signal!;

        if (phase === 'headers') {
          return new Promise<Response>(() => {});
        }

        return new Response(
          new ReadableStream<Uint8Array>({
            cancel() {
              cancelled++;
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      }) as typeof fetch;
      const caller = new AbortController(),
        provider = new OpenRouterProvider(fakeKey, transport);
      let settled = false;
      const pending = provider.summarize(fixtureReport, publicPolicy, caller.signal);
      void pending.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      await Promise.resolve();
      t.mock.timers.tick(30_001);
      await Promise.resolve();
      assert.equal(settled, false);
      assert.equal(signal.aborted, false);
      const rejected = assert.rejects(pending, (error) => {
        assert.deepEqual(diagnostic(error), {
          phase: outcome === 'deadline' ? 'deadline' : 'caller_abort',
          reason: outcome === 'deadline' ? 'timeout' : 'aborted',
        });

        return true;
      });

      if (outcome === 'deadline') {
        t.mock.timers.tick(59_998);
        assert.equal(signal.aborted, false);
        t.mock.timers.tick(1);
      } else {
        caller.abort();
      }

      await rejected;
      assert.equal(signal.aborted, true);
      assert.equal(calls, 1);
      assert.equal(cancelled, phase === 'body' ? 1 : 0);
      assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
    });
  }
}

test('adapter fixture/paid policy still aborts at 30s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal!: AbortSignal;
  const provider = new OpenRouterProvider(fakeKey, (async (_url, init) => {
    signal = init!.signal!;

    return new Promise<Response>(() => {});
  }) as typeof fetch);
  const pending = provider.summarize(fixtureReport, legacyPolicy, new AbortController().signal);
  const rejected = assert.rejects(pending);
  t.mock.timers.tick(29_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  await rejected;
  assert.equal(signal.aborted, true);
});

test('summary service keeps public admission alive beyond old 30s and aborts/releases at 90s or caller cancellation', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const runtime = new LlmRuntime(true),
    reports = { read: () => fixtureReport } as unknown as ReportReader;
  runtime.policy = () => publicPolicy;
  let calls = 0,
    signal!: AbortSignal;
  runtime.provider = () => ({
    summarize: async (_report, _policy, s) => {
      calls++;
      signal = s;

      return new Promise<unknown>(() => {});
    },
  });
  const service = new LlmService(reports, runtime, {} as LlmQuotaRuntime);
  const body = {
    reportVersion: fixtureReport.reportVersion,
    consent: { accepted: true, policyVersion: publicPolicy.version },
  };
  const identity = () => ({ subject: 'a'.repeat(32), scope: ['scan:read'] });
  for (const outcome of ['deadline', 'caller'] as const) {
    const caller = new AbortController();
    const pending = service.summary(identity, fixtureReport.scanId, body, caller.signal);
    const rejected = assert.rejects(pending);
    t.mock.timers.tick(30_001);
    assert.equal(signal.aborted, false);

    if (outcome === 'deadline') {
      t.mock.timers.tick(59_998);
      assert.equal(signal.aborted, false);
      t.mock.timers.tick(1);
    } else {
      caller.abort();
    }

    await rejected;
    assert.equal(signal.aborted, true);
    assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
  }
  // The second invocation reaching the provider proves owner capacity was released.
  assert.equal(calls, 2);
});
