import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { before, mock, type TestContext } from 'node:test';
import net from 'node:net';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';
import {
  qualificationFixture,
  type MemoryResponse,
  SYNTHETIC_KEY,
} from './release-qualification-20261114.fixture.js';

before(() => {
  // Configure only this disposable process; never enumerate inherited credentials/env.
  process.env = { TSX_DISABLE_CACHE: '1' };
  const denied = () => {
    throw Error('QUALIFICATION_REAL_NETWORK_FORBIDDEN');
  };
  mock.method(net.Socket.prototype, 'connect', denied);
  mock.method(net.Server.prototype, 'listen', denied);
  mock.method(dns, 'lookup', denied);
  mock.method(dns, 'resolve', denied);
  mock.method(dns.promises, 'lookup', denied);
  mock.method(dns.promises, 'resolve', denied);
  mock.method(globalThis, 'fetch', denied);
  syncBuiltinESMExports();
});
const error = (res: MemoryResponse, status: number, code: string) => {
  assert.equal(res.status, status, res.text);
  assert.equal(res.json().errorCode, code);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert(!res.text.includes(SYNTHETIC_KEY));
  assert.doesNotMatch(res.text, /SYNTHETIC_PRIVATE|sqlite|\/auth\//);
};
const read = (path: string, sql: string) => {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    return db.prepare(sql).all() as Record<string, unknown>[];
  } finally {
    db.close();
  }
};

for (const provider of ['moduleapi', 'openai', 'openrouter'] as const) {
  test(
    `qualification: ${provider} real Nest/Express + four stores; receipt/commit precede first response byte; replay/restart GET only`,
    { timeout: 20000 },
    async (t) => {
      const f = await qualificationFixture(provider);
      try {
        const beforeAccount = f.logical(),
          countersBeforeAccount = f.counters;
        const accountBefore = await f.accountUsage();
        assert.equal(accountBefore.status, 200, accountBefore.text);
        assert.equal(accountBefore.headers['cache-control'], 'no-store');
        assert.deepEqual(
          accountBefore.json(),
          provider === 'openrouter'
            ? { subject: f.existing.owner, available: false, reason: 'unavailable' }
            : {
                subject: f.existing.owner,
                available: true,
                lifetimeBudget: f.ledger.snapshot(f.existing.owner, f.existing.ids.main).lifetimeBudget,
              },
        );
        assert.deepEqual(f.logical(), beforeAccount);
        assert.deepEqual(f.counters, countersBeforeAccount);
        const context = await f.get('context');
        assert.equal(context.status, 200, context.text);
        assert.equal(context.headers['cache-control'], 'no-store');
        const disclosure = context.json().disclosure as Record<string, unknown>;

        if (provider === 'moduleapi') {
          assert.equal(disclosure.retention, 'unknown');
          assert.equal(disclosure.tariffVerified, false);
        }

        let summaryWitness = false;
        const summary = await f.post('summary', f.summaryBody(), {
          beforeHead(status) {
            if (status !== 200) {
              return;
            }

            summaryWitness = true;
            assert.equal(f.rows()[0].state, 'settled');
            assert.equal(f.rows()[0].cost, provider === 'openrouter' ? 0 : 40);
            const stored = read(f.historyPath, 'SELECT content FROM llm_summary');
            assert(stored.some((row) => String(row.content).includes(f.existing.ids.main)));
          },
        });
        assert.equal(summary.status, 200, summary.text);
        assert(summaryWitness);
        assert.equal(f.counters.sends, 1);
        assert.equal(f.app.getHttpServer().listening, false);
        const body = await f.chatBody(await f.grantChat());
        let chatWitness = false;
        const chat = await f.post('chat', body, {
          headers: { accept: 'application/x-ndjson' },
          beforeHead(status) {
            if (status !== 200) {
              return;
            }

            chatWitness = true;
            assert.equal(f.rows().at(-1)!.state, 'settled');
            const heads = read(f.historyPath, 'SELECT content FROM history_head').map((row) =>
              JSON.parse(String(row.content)),
            );
            assert(heads.some((head) => head.turns.at(-1)?.state === 'completed' && head.pending === null));
          },
        });
        assert.equal(chat.status, 200, chat.text);
        assert(chatWitness);
        const frames = chat.text
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
        assert.equal(frames[0].type, 'usage');
        assert.equal(frames.at(-1).type, 'done');
        assert.equal(frames.at(-1).outcome, 'completed');
        assert(frames.some((frame) => frame.type === 'citation'));
        assert(frames.every((frame) => frame.nativeProviderStream === false));
        assert.equal(f.counters.sends, 2);
        assert.equal(f.counters.fallbacks, 0);
        const beforeReplay = f.logical();
        const replay = await f.post('chat', body);
        assert.equal(replay.status, 200, replay.text);
        assert.equal(f.counters.sends, 2);
        assert.deepEqual(f.logical(), beforeReplay);
        const beforeRestart = f.logical();
        const accountAfter = await f.accountUsage();
        assert.equal(accountAfter.status, 200, accountAfter.text);
        assert.deepEqual(
          accountAfter.json(),
          provider === 'openrouter'
            ? { subject: f.existing.owner, available: false, reason: 'unavailable' }
            : {
                subject: f.existing.owner,
                available: true,
                lifetimeBudget: f.ledger.snapshot(f.existing.owner, f.existing.ids.main).lifetimeBudget,
              },
        );
        assert.deepEqual(f.logical(), beforeRestart);
        assert.equal(f.counters.sends, 2);
        await f.restart();
        const accountReopened = await f.accountUsage();
        assert.equal(accountReopened.status, 200, accountReopened.text);
        assert.deepEqual(accountReopened.json(), accountAfter.json());
        const saved = await f.get('summary');
        assert.equal(saved.status, 200, saved.text);
        assert.deepEqual(saved.json(), summary.json());
        const history = await f.get('history');
        assert.equal(history.status, 200, history.text);
        assert(history.text.includes('completed'));
        assert.deepEqual(f.logical(), beforeRestart);
        assert.equal(f.counters.sends, 2);
        t.diagnostic(
          JSON.stringify({
            provider,
            realRouter: true,
            realReportReader: true,
            stores: 4,
            sockets: 0,
            sends: 2,
            summaryCommitBeforeHead: summaryWitness,
            chatCommitBeforeHead: chatWitness,
            durableReopen: true,
            singleQuotaRuntimeDefinition: true,
            sharedAccountPublicRuntimeAndAuth: true,
            actualPassiveAccountGet: true,
          }),
        );
      } finally {
        await f.close();
      }
    },
  );
}

for (const refusal of [
  'foreign',
  'anonymous',
  'consent',
  'old-provider-consent',
  'stale-report',
  'injected-endpoint',
  'injected-rates',
  'cross-site',
  'origin',
  'disabled',
] as const) {
  test(
    `qualification: actual API rejects ${refusal} before quota/key/send/summary write`,
    { timeout: 10000 },
    async () => {
      const f = await qualificationFixture();
      try {
        let body: unknown = f.summaryBody();
        const extra: { cookie?: string; headers?: Record<string, string> } = {};
        const expected: Record<typeof refusal, [number, string]> = {
          foreign: [404, 'LLM_UNAVAILABLE'],
          anonymous: [401, 'UNAUTHORIZED'],
          consent: [403, 'LLM_CONSENT_REQUIRED'],
          'old-provider-consent': [409, 'LLM_STALE_POLICY'],
          'stale-report': [409, 'LLM_STALE_REPORT'],
          'injected-endpoint': [400, 'LLM_INVALID_REQUEST'],
          'injected-rates': [400, 'LLM_INVALID_REQUEST'],
          'cross-site': [403, 'INVALID_BROWSER_REQUEST'],
          origin: [403, 'INVALID_ORIGIN'],
          disabled: [503, 'LLM_CONFIGURATION_UNAVAILABLE'],
        };

        if (refusal === 'foreign') {
          extra.cookie = f.existing.otherCookie;
        }

        if (refusal === 'anonymous') {
          extra.cookie = '';
        }

        if (refusal === 'consent') {
          body = {
            ...f.summaryBody(),
            consent: { accepted: false, policyVersion: f.runtime.resolve()!.version },
          };
        }

        if (refusal === 'old-provider-consent') {
          body = { ...f.summaryBody(), consent: { accepted: true, policyVersion: 'a'.repeat(64) } };
        }

        if (refusal === 'stale-report') {
          body = { ...f.summaryBody(), reportVersion: 'b'.repeat(64) };
        }

        if (refusal === 'injected-endpoint') {
          body = { ...f.summaryBody(), endpoint: 'https://foreign.invalid' };
        }

        if (refusal === 'injected-rates') {
          body = { ...f.summaryBody(), inputPriceMicrosPerMillion: 0 };
        }

        if (refusal === 'cross-site') {
          extra.headers = { 'sec-fetch-site': 'cross-site' };
        }

        if (refusal === 'origin') {
          extra.headers = { origin: 'https://foreign.invalid' };
        }

        if (refusal === 'disabled') {
          f.disable();
        }

        const before = f.logical();
        const res = await f.post('summary', body, extra);
        error(res, ...expected[refusal]);
        assert.equal(f.counters.credentials, 0);
        assert.equal(f.counters.sends, 0);

        if (refusal === 'foreign') {
          const absent = await f.post('summary', body, { id: '00000000-0000-0000-0000-000000000000' });
          assert.equal(absent.status, res.status);
          assert.deepEqual(absent.json(), res.json());
        }

        assert.deepEqual(f.rows(), []);
        assert.deepEqual(f.logical(), before);
      } finally {
        await f.close();
      }
    },
  );
}

for (const provider of ['moduleapi', 'openai', 'openrouter'] as const) {
  test(
    `qualification: ${provider} UNKNOWN survives real API error, full object restart and passive GET`,
    { timeout: 15000 },
    async () => {
      const f = await qualificationFixture(provider);
      try {
        f.setMode('unknown');
        const response = await f.post('summary', f.summaryBody());
        error(response, 502, 'LLM_PROVIDER_UNAVAILABLE');
        assert.equal(f.counters.sends, 1);
        const row = f.rows()[0];
        assert.equal(row.state, 'dispatched');
        assert.equal(row.cost, row.reserve_cost);
        assert.equal(row.input, row.reserve_input);
        assert.equal(row.output, row.reserve_output);
        assert.equal(read(f.historyPath, 'SELECT count(*) n FROM llm_summary')[0].n, 1);
        const before = f.logical();
        await f.restart();
        error(await f.get('summary'), 404, 'LLM_SUMMARY_MISSING');
        for (const endpoint of ['usage', 'readiness', 'context', 'history', 'chat/context', 'chat/usage']) {
          const res = await f.get(endpoint);
          assert.equal(res.status, 200, res.text);
        }
        assert.deepEqual(f.logical(), before);
        assert.deepEqual(f.rows(), [row]);
        assert.equal(f.counters.sends, 1);

        if (provider !== 'openrouter') {
          const usage = f.ledger.snapshot(f.existing.owner, f.existing.ids.main);
          assert.equal(usage.lifetimeBudget!.heldMicros, row.reserve_cost);
          assert.equal(usage.lifetimeBudget!.usedMicros, 0);
          const account = await f.accountUsage();
          assert.equal(account.status, 200, account.text);
          assert.deepEqual(account.json(), {
            subject: f.existing.owner,
            available: true,
            lifetimeBudget: usage.lifetimeBudget,
          });
          assert.deepEqual(f.logical(), before);
          assert.equal(f.counters.sends, 1);
        }
      } finally {
        await f.close();
      }
    },
  );
}

for (const provider of ['moduleapi', 'openai', 'openrouter'] as const) {
  test(
    `qualification: ${provider} late valid receipt after expiry and day rollover cannot settle/refund dispatched liability`,
    { timeout: 15000 },
    async () => {
      // Only QuotaLedger's supported clock seam advances; auth/report/history clocks stay real.
      let clock = Date.now();
      const f = await qualificationFixture(provider, { quotaClock: () => clock });
      try {
        f.after(() => {
          clock += 86400001;
        });
        error(await f.post('summary', f.summaryBody()), 502, 'LLM_PROVIDER_UNAVAILABLE');
        const row = f.rows()[0];
        assert.equal(row.state, 'dispatched');
        assert.equal(row.cost, row.reserve_cost);
        assert.equal(row.input, row.reserve_input);
        assert.equal(row.output, row.reserve_output);
        const usage = f.ledger.snapshot(f.existing.owner, f.existing.ids.main);
        assert.equal(usage.user.carried.input, row.reserve_input);
        assert.equal(usage.user.carried.output, row.reserve_output);
        assert.equal(usage.user.carried.costMicros, row.reserve_cost);

        if (provider !== 'openrouter') {
          assert.equal(usage.lifetimeBudget!.heldMicros, row.reserve_cost);
        }

        const before = f.logical();
        await f.restart();
        error(await f.get('summary'), 404, 'LLM_SUMMARY_MISSING');
        assert.equal((await f.get('usage')).status, 200);
        assert.deepEqual(f.logical(), before);
        assert.deepEqual(f.rows(), [row]);
        assert.equal(f.counters.sends, 1);
      } finally {
        await f.close();
      }
    },
  );
}

async function afterDispatchDeadline(
  t: TestContext,
  f: Awaited<ReturnType<typeof qualificationFixture>>,
  endpoint: 'summary' | 'chat',
  body: unknown,
) {
  f.setMode('timeout');
  let dispatched!: () => void;
  const sent = new Promise<void>((resolve) => {
    dispatched = resolve;
  });
  f.after(dispatched);
  // Freeze both clocks before ingress: synchronous SQLite admission under full-suite
  // CPU load must not consume the deadline before the scenario's required send.
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  try {
    let settled = false;
    const pending = f.post(
      endpoint,
      body,
      endpoint === 'chat' ? { headers: { accept: 'application/x-ndjson' } } : {},
    );
    void pending.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await Promise.race([
      sent,
      pending.then((response) =>
        assert.fail(`deadline scenario completed before dispatch: ${response.status} ${response.text}`),
      ),
    ]);
    assert.equal(f.counters.sends, 1);
    assert.equal(f.counters.aborted, 0);
    assert.equal(f.rows()[0].state, 'dispatched');
    t.mock.timers.tick(299);
    await Promise.resolve();
    assert.equal(settled, false);
    assert.equal(f.counters.aborted, 0);
    t.mock.timers.tick(1);
    const response = await pending;
    assert.equal(f.counters.aborted, 1);
    assert.equal(f.counters.sends, 1);
    t.mock.timers.tick(10_000);
    assert.equal(f.counters.sends, 1);

    return response;
  } finally {
    t.mock.timers.reset();
    f.after(undefined);
  }
}

test(
  'qualification: controlled production deadline keeps dispatched UNKNOWN and storage hold; no retry/refund on restart',
  { timeout: 15000 },
  async (t) => {
    const f = await qualificationFixture('moduleapi', { timeoutMs: 300 });
    try {
      const response = await afterDispatchDeadline(t, f, 'summary', f.summaryBody());
      assert([502, 503].includes(response.status), response.text);
      assert(['LLM_REQUEST_ABORTED', 'LLM_PROVIDER_UNAVAILABLE'].includes(String(response.json().errorCode)));
      assert.equal(f.counters.sends, 1);
      assert.equal(f.counters.aborted, 1);
      assert.equal(f.rows()[0].state, 'dispatched');
      const before = f.logical();
      await f.restart();
      error(await f.get('summary'), 404, 'LLM_SUMMARY_MISSING');
      assert.deepEqual(f.logical(), before);
      assert.equal(f.counters.sends, 1);
      assert.equal(f.rows()[0].cost, f.rows()[0].reserve_cost);
      t.diagnostic(
        JSON.stringify({
          deadlineStatus: response.status,
          deadlineCode: response.json().errorCode,
          controlledDeadlineMs: 300,
          dispatchProvenBeforeTick: true,
          retainedUnknown: true,
        }),
      );
    } finally {
      await f.close();
    }
  },
);

for (const mode of ['bad-citation', 'english'] as const) {
  test(
    `qualification: ${mode} output is rejected AFTER actual usage settlement and preserves previous durable summary`,
    { timeout: 10000 },
    async () => {
      const f = await qualificationFixture();
      try {
        const initial = await f.post('summary', f.summaryBody());
        assert.equal(initial.status, 200, initial.text);
        f.setMode(mode);
        const res = await f.post('summary', f.summaryBody());
        error(res, 502, 'LLM_INVALID_RESPONSE');
        assert.equal(f.counters.sends, 2);
        assert.deepEqual(
          f.rows().map((row) => [row.state, row.cost]),
          [
            ['settled', 40],
            ['settled', 40],
          ],
        );
        const saved = await f.get('summary');
        assert.equal(saved.status, 200, saved.text);
        assert.deepEqual(saved.json(), initial.json());
      } finally {
        await f.close();
      }
    },
  );
}

test(
  'qualification: over-observation is fault liability, not settlement or zero refund',
  { timeout: 10000 },
  async () => {
    const f = await qualificationFixture();
    try {
      f.setMode('overage');
      error(await f.post('summary', f.summaryBody()), 502, 'LLM_PROVIDER_UNAVAILABLE');
      const row = f.rows()[0];
      assert.equal(row.state, 'fault');
      assert(row.cost >= row.reserve_cost);
      const before = f.logical();
      await f.restart();
      error(await f.get('summary'), 404, 'LLM_SUMMARY_MISSING');
      assert.deepEqual(f.logical(), before);
      assert.equal(
        f.ledger.snapshot(f.existing.owner, f.existing.ids.main).lifetimeBudget!.heldMicros,
        row.cost,
      );
    } finally {
      await f.close();
    }
  },
);

for (const phase of ['before-guard', 'after-send'] as const) {
  for (const changed of ['session', 'policy', 'report'] as const) {
    test(
      `qualification: actual ${changed} change ${phase} cannot publish stale success`,
      { timeout: 10000 },
      async () => {
        const f = await qualificationFixture();
        try {
          const change = () =>
            changed === 'policy'
              ? f.rotate()
              : changed === 'report'
                ? f.invalidateReport()
                : f.auth.revoke(f.existing.cookie.slice('demo_session='.length));

          if (phase === 'before-guard') {
            f.before(change);
          } else {
            f.after(change);
          }

          const res = await f.post('summary', f.summaryBody());
          assert.notEqual(res.status, 200, res.text);
          assert.equal(f.counters.sends, phase === 'before-guard' ? 0 : 1);
          assert.equal(f.rows()[0].state, phase === 'before-guard' ? 'released' : 'settled');
          assert.equal(f.rows()[0].cost, phase === 'before-guard' ? 0 : 40);
          assert.doesNotMatch(res.text, /Сканер сообщил|synthetic_release/);
          assert.equal(f.counters.fallbacks, 0);
        } finally {
          await f.close();
        }
      },
    );
  }
}

test(
  'qualification: empty GET/context/readiness performs zero four-store commits, generation or head/summary allocations',
  { timeout: 10000 },
  async () => {
    const f = await qualificationFixture();
    const observers = f.paths.map((path) => new Database(path, { readonly: true, fileMustExist: true }));
    try {
      const versions = observers.map((db) => db.pragma('data_version', { simple: true })),
        before = f.logical();
      for (let repeat = 0; repeat < 3; repeat++) {
        const account = await f.accountUsage();
        assert.equal(account.status, 200, account.text);
        assert.equal(account.json().available, true);
        assert.equal(account.headers['cache-control'], 'no-store');
        error(await f.get('summary'), 404, 'LLM_SUMMARY_MISSING');
        for (const endpoint of ['context', 'readiness', 'usage', 'history', 'chat/context', 'chat/usage']) {
          const res = await f.get(endpoint);
          assert.equal(res.status, 200, res.text);
        }
      }
      assert.deepEqual(
        observers.map((db) => db.pragma('data_version', { simple: true })),
        versions,
      );
      assert.deepEqual(f.logical(), before);
      assert.deepEqual(f.counters, { sends: 0, credentials: 0, fallbacks: 0, aborted: 0 });
      error(
        await f.post('summary', f.summaryBody(f.existing.ids.empty), { id: f.existing.ids.empty }),
        409,
        'LLM_NO_EVIDENCE',
      );
      assert.deepEqual(f.logical(), before);
      assert.deepEqual(f.rows(), []);
    } finally {
      observers.forEach((db) => db.close());
      await f.close();
    }
  },
);

for (const provider of ['moduleapi', 'openai', 'openrouter'] as const) {
  test(
    `qualification: ${provider} chat UNKNOWN publishes no fake usage/reply; durable failed turn, passive restart and mutation replay`,
    { timeout: 15000 },
    async () => {
      const f = await qualificationFixture(provider);
      try {
        const body = await f.chatBody(await f.grantChat());
        f.setMode('unknown');
        let failedCommitWitness = false;
        const response = await f.post('chat', body, {
          headers: { accept: 'application/x-ndjson' },
          beforeHead(status) {
            if (status !== 200) {
              return;
            }

            assert.equal(f.rows()[0].state, 'dispatched');
            const head = JSON.parse(
              String(read(f.historyPath, 'SELECT content FROM history_head')[0].content),
            );
            assert.equal(head.pending, null);
            assert.equal(head.turns[0].state, 'failed');
            assert.equal(head.turns[0].reply, undefined);
            failedCommitWitness = true;
          },
        });
        assert.equal(response.status, 200, response.text);
        assert(failedCommitWitness);
        const frames = response.text
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
        // history-delivery.ts:95–113 defines UNKNOWN as one terminal error,
        // not a fake completion/done frame or a fabricated zero-usage receipt.
        assert.equal(frames.length, 1);
        assert.equal(frames[0].type, 'error');
        assert.equal(frames[0].receipt, 'unavailable');
        assert(!frames.some((frame) => ['usage', 'delta', 'citation', 'done'].includes(frame.type)));
        assert.doesNotMatch(response.text, /Сканер сообщил|synthetic_release|SYNTHETIC_PRIVATE/);
        const row = f.rows()[0];
        assert.equal(row.cost, row.reserve_cost);
        assert.equal(f.counters.sends, 1);
        assert.equal(read(f.historyPath, 'SELECT count(*) n FROM history_completion_space')[0].n, 0);
        const before = f.logical();
        await f.restart();
        for (const endpoint of ['history', 'chat/context', 'chat/usage']) {
          assert.equal((await f.get(endpoint)).status, 200);
        }
        assert.deepEqual(f.logical(), before);
        const replay = await f.post('chat', body);
        assert.equal(replay.status, 200, replay.text);
        assert.equal(f.counters.sends, 1);
        assert.deepEqual(f.logical(), before);
        assert.deepEqual(f.rows(), [row]);
      } finally {
        await f.close();
      }
    },
  );
}

test(
  'qualification: controlled chat deadline cancels saved turn without refunding dispatched UNKNOWN on restart',
  { timeout: 15000 },
  async (t) => {
    const f = await qualificationFixture('moduleapi', { timeoutMs: 300 });
    try {
      const body = await f.chatBody(await f.grantChat());
      const response = await afterDispatchDeadline(t, f, 'chat', body);
      assert.notEqual(response.status, 200, response.text);
      assert.equal(f.counters.sends, 1);
      assert.equal(f.counters.aborted, 1);
      assert.equal(f.rows()[0].state, 'dispatched');
      assert.equal(f.rows()[0].cost, f.rows()[0].reserve_cost);
      const head = JSON.parse(String(read(f.historyPath, 'SELECT content FROM history_head')[0].content));
      assert.equal(head.pending, null);
      assert.equal(head.turns[0].state, 'cancelled');
      assert.equal(head.turns[0].reply, undefined);
      const before = f.logical();
      await f.restart();
      assert.equal((await f.get('history')).status, 200);
      assert.deepEqual(f.logical(), before);
      assert.equal(f.counters.sends, 1);
    } finally {
      await f.close();
    }
  },
);

test(
  'qualification: new process reopens actual stores and runs real GET routes without provider/key construction',
  { timeout: 15000 },
  async (t) => {
    const f = await qualificationFixture();
    let closed = false;
    try {
      const response = await f.post('summary', f.summaryBody());
      assert.equal(response.status, 200, response.text);
      const before = f.logical(),
        input = JSON.stringify({ directory: f.directory, existing: f.existing, expected: response.json() });
      await f.close();
      closed = true;
      const program = `import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import dns from 'node:dns';
      import {qualificationFixture} from ${JSON.stringify(new URL('./release-qualification-20261114.fixture.ts', import.meta.url).href)};
      const denied=()=>{throw Error('CHILD_NETWORK_FORBIDDEN')};net.Socket.prototype.connect=denied;net.Server.prototype.listen=denied;dns.lookup=denied;globalThis.fetch=denied;
      process.env={TSX_DISABLE_CACHE:'1'};const input=JSON.parse(fs.readFileSync(0,'utf8'));
      const f=await qualificationFixture('moduleapi',{directory:input.directory,existing:input.existing,forbidGeneration:true});
      try{const before=f.logical();const s=await f.get('summary');assert.equal(s.status,200);assert.deepEqual(s.json(),input.expected);
      for(const p of ['context','history','usage','readiness'])assert.equal((await f.get(p)).status,200);
      assert.deepEqual(f.logical(),before);assert.equal(f.counters.sends,0);assert.equal(f.counters.credentials,0);console.log(JSON.stringify({freshProcessGet:true,stores:4,keys:0,sends:0,listeners:0}));}finally{await f.close();}`;
      const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', program], {
        cwd: new URL('../../..', import.meta.url),
        env: { PATH: '/usr/bin:/bin', TSX_DISABLE_CACHE: '1' },
        input,
        timeout: 10000,
        encoding: 'utf8',
      });
      assert.equal(JSON.parse(out).freshProcessGet, true);
      assert.deepEqual(f.logical(), before);
      t.diagnostic(out.trim());
    } finally {
      if (!closed) {
        await f.close();
      }
    }
  },
);
