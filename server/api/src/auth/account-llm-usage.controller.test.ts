import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import https from 'node:https';
import tls from 'node:tls';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NestFactory } from '@nestjs/core';
import Database from 'better-sqlite3';
import { AuthModule } from './auth.module.js';
import { AuthStore } from './auth.store.js';
import { QuotaLedger } from '../llm/quota-ledger.js';
import { LlmQuotaRuntime } from '../llm/quota-runtime.js';
import { quotaPolicyFromEnvironment, type QuotaPolicy } from '../llm/quota-policy.js';
import { quotaEnv } from '../llm/tests/quota-fixtures.js';

const quotaEnvironment = {
  ...quotaEnv,
  LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
  LLM_QUOTA_USER_COST_USD: undefined,
  LLM_QUOTA_SCAN_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
  LLM_QUOTA_LIFETIME_USER_COST_MICROS: '10000000',
};
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function seed(db: Database.Database, owner: string, state: string, cost: number) {
  db.prepare('INSERT INTO quota_attempt VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)').run(
    randomUUID(),
    hash(owner),
    hash(randomUUID()),
    'a'.repeat(64),
    'b'.repeat(64),
    'c'.repeat(64),
    '{"legacyLimitMicros":5000000}',
    0,
    1,
    state,
    1,
    1,
    cost,
    1,
    1,
    cost,
  );
}

function authRows(db: Database.Database) {
  return [
    db.prepare('SELECT * FROM sqlite_master ORDER BY name').all(),
    db.prepare('SELECT * FROM users ORDER BY id').all(),
    db.prepare('SELECT * FROM sessions ORDER BY token_hash').all(),
    db.prepare('SELECT * FROM trusted_sessions ORDER BY token_hash').all(),
    db.prepare('SELECT * FROM user_auth_state ORDER BY user_id').all(),
    db.prepare('SELECT * FROM browser_access ORDER BY id').all(),
    db.prepare('SELECT * FROM auth_attempts ORDER BY bucket').all(),
    db.prepare('SELECT * FROM password_resets ORDER BY token_hash').all(),
  ];
}

test(
  'real auth-module GET is cookie-owned, no-store, enrollment/provider/scan independent and strictly passive',
  { timeout: 20000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'account-usage-http-'));
    const environment = {
      ...quotaEnvironment,
      AUTH_DB_PATH: join(dir, 'auth.sqlite'),
      AUTH_ORIGIN: 'https://account.example.invalid',
      AUTH_ALLOW_INSECURE_LOCAL_HTTP: undefined,
      SCAN_BROWSER_ALLOWED_USER_IDS: undefined,
      SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: undefined,
      SCAN_LEDGER_PATH: join(dir, 'must-not-exist.sqlite'),
    };
    const keys = Object.keys(environment),
      previous = keys.map((key) => process.env[key]);
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    const path = join(dir, 'llm-usage.sqlite'),
      missingPath = join(dir, 'absent', 'llm-usage.sqlite');
    const policy = quotaPolicyFromEnvironment()!;
    const quota = new QuotaLedger(path, policy, Date.now, true);
    quota.close();
    const app = await NestFactory.create(AuthModule, { logger: false });
    let authObserver: Database.Database | undefined, quotaObserver: Database.Database | undefined;
    try {
      // Standalone AuthModule is the actual registration: no LLM factory, scan,
      // report, history, consent, worker or JWT service is composed for this route.
      assert.deepEqual(Reflect.getMetadata('imports', AuthModule) ?? [], []);
      const providerNames = (Reflect.getMetadata('providers', AuthModule) as Array<{ name: string }>).map(
        (provider) => provider.name,
      );
      assert.deepEqual(providerNames.sort(), [
        'AccountLlmUsageService',
        'AuthStore',
        'LlmQuotaRuntime',
        'PasswordResetService',
      ]);
      const auth = app.get(AuthStore),
        runtime = app.get(LlmQuotaRuntime);
      const owner = (await auth.register('owner@example.invalid', 'synthetic-account-password-1234'))!;
      const foreign = (await auth.register('foreign@example.invalid', 'synthetic-account-password-1234'))!;
      const empty = (await auth.register('empty@example.invalid', 'synthetic-account-password-1234'))!;
      const tokens = [owner, foreign, empty].map((user) => auth.createSession(user.id));
      const cookies = tokens.map((token) => `demo_session=${token}`);
      const writer = new Database(path);
      try {
        seed(writer, owner.id, 'settled', 1_500_000);
        seed(writer, owner.id, 'reserved', 200_000);
        seed(writer, owner.id, 'dispatched', 300_000);
        seed(writer, owner.id, 'fault', 600_000);
        seed(writer, owner.id, 'released', 500_000);
        seed(writer, foreign.id, 'settled', 9_000_000);
        seed(writer, foreign.id, 'dispatched', 8_000_000);
      } finally {
        writer.close();
      }
      const actualRead = QuotaLedger.readLifetimeBudget;
      let target = path;
      const passive = t.mock.method(
        QuotaLedger,
        'readLifetimeBudget',
        (requested: string, current: QuotaPolicy, subject: string) => {
          assert.equal(requested, '/auth/llm-usage.sqlite', 'only fixed server composition selects storage');

          return actualRead(target, current, subject);
        },
      );
      const writable = t.mock.method(runtime, 'ledger', () =>
        assert.fail('GET must not allocate a writable quota ledger'),
      );
      const mutators = [
        'snapshot',
        'reserve',
        'dispatch',
        'release',
        'observe',
        'reserveOpenAi',
        'reserveModuleApi',
      ] as const;
      const mutations = mutators.map((method) =>
        t.mock.method(QuotaLedger.prototype, method, () => assert.fail(`GET called ${method}`)),
      );
      const authMutators = [
        'sessionForToken',
        'guardSession',
        'rateLimit',
        'createSession',
        'revoke',
      ] as const;
      const authWrites = authMutators.map((method) =>
        t.mock.method(auth, method, () => assert.fail(`GET called auth ${method}`)),
      );
      const outbound = [
        t.mock.method(https, 'request', () => assert.fail('no outbound HTTPS')),
        t.mock.method(https, 'get', () => assert.fail('no outbound HTTPS GET')),
        t.mock.method(tls, 'connect', () => assert.fail('no TLS/provider connection')),
      ];
      await app.listen(0, '127.0.0.1');
      const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
      const realFetch = globalThis.fetch;
      t.mock.method(globalThis, 'fetch', (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        assert.equal(new URL(String(input)).origin, base, 'only disposable loopback HTTP is allowed');

        return realFetch(input, init);
      });
      const url = `${base}/api/v1/auth/ai-usage`;
      const get = (cookie = cookies[0], suffix = '', headers: Record<string, string> = {}) =>
        fetch(url + suffix, { headers: { cookie, ...headers } });
      authObserver = new Database(environment.AUTH_DB_PATH, { readonly: true, fileMustExist: true });
      quotaObserver = new Database(path, { readonly: true, fileMustExist: true });
      const beforeAuth = authRows(authObserver),
        beforeQuota = quotaObserver.prepare('SELECT * FROM quota_attempt ORDER BY id').all();
      const clock = quotaObserver.prepare('SELECT * FROM quota_meta').all(),
        physical = readFileSync(path);
      const versions = [authObserver, quotaObserver].map((db) => db.pragma('data_version', { simple: true }));
      const prepare = Database.prototype.prepare;
      const readOnlySql = t.mock.method(
        Database.prototype,
        'prepare',
        function (this: Database.Database, sql: string) {
          assert.match(sql, /^SELECT\b/i, 'GET must only prepare fixed read queries');

          return prepare.call(this, sql);
        },
      );
      const pragma = Database.prototype.pragma;
      const readOnlyPragma = t.mock.method(
        Database.prototype,
        'pragma',
        function (this: Database.Database, sql: string, options?: Database.PragmaOptions) {
          assert.match(
            sql,
            /^(?:application_id|user_version|page_size|page_count|journal_mode|data_version)$/,
          );

          return pragma.call(this, sql, options);
        },
      );
      const noExec = t.mock.method(Database.prototype, 'exec', () =>
        assert.fail('GET may not execute SQL writes/schema/cleanup'),
      );
      const expected = [
        {
          subject: owner.id,
          available: true,
          lifetimeBudget: {
            limitMicros: 10_000_000,
            usedMicros: 1_500_000,
            heldMicros: 1_100_000,
            remainingMicros: 7_400_000,
          },
        },
        {
          subject: foreign.id,
          available: true,
          lifetimeBudget: {
            limitMicros: 10_000_000,
            usedMicros: 9_000_000,
            heldMicros: 8_000_000,
            remainingMicros: 0,
          },
        },
        {
          subject: empty.id,
          available: true,
          lifetimeBudget: {
            limitMicros: 10_000_000,
            usedMicros: 0,
            heldMicros: 0,
            remainingMicros: 10_000_000,
          },
        },
      ];
      for (let repeat = 0; repeat < 3; repeat++) {
        for (let i = 0; i < cookies.length; i++) {
          // Auth GET policy, like /me: missing or foreign Origin is not a POST gate.
          const response = await get(
            cookies[i],
            '',
            repeat === 1 ? { origin: 'https://foreign.invalid' } : {},
          );
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), expected[i]);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('set-cookie'), null);
          assert.equal(response.headers.get('access-control-allow-origin'), null);
        }
      }
      // Client-selected owners/scans/limits/SQL cannot affect this endpoint.
      const quotaReads = passive.mock.callCount();
      for (const query of [
        `?subject=${foreign.id}`,
        `?owner=${foreign.id}`,
        '?scanId=chosen',
        '?limitMicros=1',
        '?subject=a&subject=b',
        '?owner%5Bid%5D=foreign',
        '?q=%27%20OR%201%3D1--',
      ]) {
        const response = await get(cookies[0], query);
        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), { errorCode: 'INVALID_INPUT' });
        assert.equal(response.headers.get('cache-control'), 'no-store');
      }
      for (const cookie of [
        '',
        'demo_session=bad',
        `demo_session=${'x'.repeat(43)}`,
        `${cookies[0]}; ${cookies[1]}`,
      ]) {
        const response = await get(cookie, '', { authorization: `Bearer ${tokens[1]}` });
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { errorCode: 'UNAUTHORIZED' });
        assert.equal(response.headers.get('cache-control'), 'no-store');
      }
      assert.equal(passive.mock.callCount(), quotaReads, 'negative ingress must not open quota storage');
      const chosenBearer = await get(cookies[0], '', { authorization: `Bearer ${tokens[1]}` });
      assert.equal(chosenBearer.status, 200);
      assert.deepEqual(await chosenBearer.json(), expected[0]);
      const cached = await get(cookies[0], '', { 'if-none-match': '"unrelated-account-etag"' });
      assert.equal(cached.status, 200);
      assert.deepEqual(await cached.json(), expected[0]);
      assert.equal(cached.headers.get('cache-control'), 'no-store');
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        assert.equal((await fetch(url, { method, headers: { cookie: cookies[0] } })).status, 404);
      }
      assert.equal((await fetch(`${base}/api/v1/scans`, { headers: { cookie: cookies[0] } })).status, 404);
      target = missingPath;
      const missing = await get();
      assert.equal(missing.status, 200);
      assert.deepEqual(await missing.json(), { subject: owner.id, available: false, reason: 'unavailable' });
      assert.equal(missing.headers.get('cache-control'), 'no-store');
      assert.equal(existsSync(join(dir, 'absent')), false);
      target = path;
      process.env.LLM_QUOTA_LIFETIME_USER_COST_MICROS = '5000000';
      const legacy = await get();
      assert.deepEqual(await legacy.json(), {
        ...expected[0],
        lifetimeBudget: { ...expected[0].lifetimeBudget, limitMicros: 5_000_000, remainingMicros: 2_400_000 },
      });
      process.env.LLM_QUOTA_ENABLED = 'false';
      const disabled = await get();
      assert.deepEqual(await disabled.json(), { subject: owner.id, available: false, reason: 'unavailable' });
      process.env.LLM_QUOTA_ENABLED = 'true';
      assert.deepEqual(authRows(authObserver), beforeAuth);
      assert.deepEqual(quotaObserver.prepare('SELECT * FROM quota_attempt ORDER BY id').all(), beforeQuota);
      assert.deepEqual(quotaObserver.prepare('SELECT * FROM quota_meta').all(), clock);
      assert.deepEqual(readFileSync(path), physical);
      assert.deepEqual(
        [authObserver, quotaObserver].map((db) => db.pragma('data_version', { simple: true })),
        versions,
      );
      assert.equal(existsSync(environment.SCAN_LEDGER_PATH), false);
      assert.deepEqual(readdirSync(dir).sort(), [
        'auth.sqlite',
        'auth.sqlite-shm',
        'auth.sqlite-wal',
        'llm-usage.sqlite',
      ]);
      assert.equal(writable.mock.callCount(), 0);
      for (const spy of [...mutations, ...authWrites, ...outbound, noExec]) {
        assert.equal(spy.mock.callCount(), 0);
      }
      readOnlySql.mock.restore();
      readOnlyPragma.mock.restore();
      noExec.mock.restore();
      for (const spy of authWrites) {
        spy.mock.restore();
      }
      // Real auth revocation during lookup is fenced before any successful bytes,
      // on both a successful quota read and a failing quota read.
      passive.mock.restore();
      for (const fail of [false, true]) {
        const token = auth.createSession(owner.id);
        const race = t.mock.method(QuotaLedger, 'readLifetimeBudget', () => {
          if (fail) {
            auth.revoke(token);
            throw new Error('secret quota failure');
          }

          const view = actualRead(path, policy, owner.id);
          queueMicrotask(() => auth.revoke(token));

          return view;
        });
        const response = await get(`demo_session=${token}`);
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { errorCode: 'UNAUTHORIZED' });
        assert.equal(response.headers.get('cache-control'), 'no-store');
        race.mock.restore();
      }
      auth.revoke(tokens[0]);
      const revoked = await get();
      assert.equal(revoked.status, 401);
      assert.deepEqual(await revoked.json(), { errorCode: 'UNAUTHORIZED' });
      const healthy = await get(cookies[1]);
      assert.equal(healthy.status, 200);
      assert.equal(((await healthy.json()) as { subject: string }).subject, foreign.id);
      auth.onModuleDestroy();
      const unavailable = await get(cookies[1]);
      assert.equal(unavailable.status, 503);
      assert.deepEqual(await unavailable.json(), { errorCode: 'AUTH_UNAVAILABLE' });
      assert.equal(unavailable.headers.get('cache-control'), 'no-store');
    } finally {
      authObserver?.close();
      quotaObserver?.close();
      await app.close();
      keys.forEach((key, i) => {
        if (previous[i] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = previous[i];
        }
      });
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test('nginx exposes only the new exact public auth GET; existing prefix/JWT denials stay intact', () => {
  const publicConfig = readFileSync(
    new URL('../../../deploy/public-stand.nginx.conf', import.meta.url),
    'utf8',
  );
  const exact = publicConfig.match(/location = \/api\/v1\/auth\/ai-usage \{([\s\S]*?)\n {8}\}/)?.[1];
  assert.ok(exact);
  assert.match(exact, /if \(\$request_method != GET\) \{ return 405; \}/);
  assert.match(exact, /if \(\$args != ""\) \{ return 400; \}/);
  assert.match(exact, /proxy_pass http:\/\/\$api_upstream;/);
  assert.match(exact, /add_header Cache-Control "no-store" always;/);
  assert.match(publicConfig, /location \^~ \/api\/v1\/auth\/ \{ return 404; \}/);
  assert.match(publicConfig, /location \^~ \/api\/ \{ return 404; \}/);
  assert.doesNotMatch(exact, /Authorization|JWT|api\/v1\/scans/);
  const standConfig = readFileSync(new URL('../../../deploy/stand.nginx.conf', import.meta.url), 'utf8');
  assert.match(
    standConfig,
    /location \^~ \/api\/v1\/auth\/ \{\s+client_max_body_size 1k;\s+proxy_pass http:\/\/\$api_upstream;/,
  );
  assert.match(standConfig, /location \^~ \/api\/ \{ return 404; \}/);
});
