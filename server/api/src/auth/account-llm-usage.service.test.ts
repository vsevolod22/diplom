import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import Database from 'better-sqlite3';
import { AuthStore } from './auth.store.js';
import { AccountLlmUsageService } from './account-llm-usage.service.js';
import { QuotaLedger } from '../llm/quota-ledger.js';
import { LlmQuotaRuntime } from '../llm/quota-runtime.js';
import { quotaPolicyFromEnvironment, type QuotaPolicy } from '../llm/quota-policy.js';
import { quotaEnv } from '../llm/tests/quota-fixtures.js';

const environment = {
  ...quotaEnv,
  LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
  LLM_QUOTA_USER_COST_USD: undefined,
  LLM_QUOTA_SCAN_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
  LLM_QUOTA_LIFETIME_USER_COST_MICROS: '10000000',
};
const policy = quotaPolicyFromEnvironment(environment)!;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function insert(db: Database.Database, owner: string, state: string, cost: number, window = 0) {
  db.prepare('INSERT INTO quota_attempt VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)').run(
    randomUUID(),
    hash(owner),
    hash(randomUUID()),
    'a'.repeat(64),
    'b'.repeat(64),
    'c'.repeat(64),
    '{"legacyLimitMicros":5000000}',
    window,
    window + 1,
    state,
    1,
    1,
    cost,
    1,
    1,
    cost,
  );
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'account-quota-read-')),
    path = join(dir, 'llm-usage.sqlite');
  const seed = new QuotaLedger(path, policy, () => 0, true);
  seed.close();
  const writer = new Database(path);

  return {
    dir,
    path,
    writer,
    close() {
      writer.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

const status = (expected: number) => (error: unknown) =>
  error instanceof HttpException && error.getStatus() === expected;

// Only disposable fixtures are opened; these probes must never touch /auth or a provider.
test('passive snapshot counts all retained policies/windows/scans by hashed owner, using the current cap', () => {
  const f = fixture();
  try {
    insert(f.writer, 'owner', 'settled', 1_000_000);
    insert(f.writer, 'owner', 'settled', 500_000, Date.now());
    insert(f.writer, 'owner', 'reserved', 200_000);
    insert(f.writer, 'owner', 'dispatched', 300_000);
    insert(f.writer, 'owner', 'fault', 600_000);
    insert(f.writer, 'owner', 'released', 999_999);
    insert(f.writer, 'foreign', 'settled', 9_000_000);
    insert(f.writer, 'foreign', 'dispatched', 8_000_000);
    const observer = new Database(f.path, { readonly: true, fileMustExist: true });
    try {
      const before = readFileSync(f.path),
        rows = observer.prepare('SELECT * FROM quota_attempt ORDER BY id').all();
      const version = observer.pragma('data_version', { simple: true });
      for (let i = 0; i < 5; i++) {
        assert.deepEqual(QuotaLedger.readLifetimeBudget(f.path, policy, 'owner'), {
          limitMicros: 10_000_000,
          usedMicros: 1_500_000,
          heldMicros: 1_100_000,
          remainingMicros: 7_400_000,
        });
        assert.deepEqual(
          QuotaLedger.readLifetimeBudget(f.path, { ...policy, lifetimeUserCostMicros: 5_000_000 }, 'owner'),
          {
            limitMicros: 5_000_000,
            usedMicros: 1_500_000,
            heldMicros: 1_100_000,
            remainingMicros: 2_400_000,
          },
        );
        assert.deepEqual(QuotaLedger.readLifetimeBudget(f.path, policy, 'foreign'), {
          limitMicros: 10_000_000,
          usedMicros: 9_000_000,
          heldMicros: 8_000_000,
          remainingMicros: 0,
        });
        for (const owner of ['new-account', "owner' OR 1=1 --"]) {
          assert.deepEqual(QuotaLedger.readLifetimeBudget(f.path, policy, owner), {
            limitMicros: 10_000_000,
            usedMicros: 0,
            heldMicros: 0,
            remainingMicros: 10_000_000,
          });
        }
      }
      assert.deepEqual(readFileSync(f.path), before);
      assert.deepEqual(observer.prepare('SELECT * FROM quota_attempt ORDER BY id').all(), rows);
      assert.equal(observer.pragma('data_version', { simple: true }), version);
      assert.deepEqual(readdirSync(f.dir), ['llm-usage.sqlite']);
    } finally {
      observer.close();
    }
  } finally {
    f.close();
  }
});

test('passive snapshot never creates missing storage and refuses unsafe files, schemas, bounds and overflow', () => {
  const f = fixture();
  try {
    const missingDir = join(f.dir, 'missing');
    assert.throws(
      () => QuotaLedger.readLifetimeBudget(join(missingDir, 'llm-usage.sqlite'), policy, 'owner'),
      status(503),
    );
    assert.equal(existsSync(missingDir), false);
    const otherDir = mkdtempSync(join(tmpdir(), 'account-quota-missing-'));
    try {
      const missing = join(otherDir, 'llm-usage.sqlite');
      assert.throws(() => QuotaLedger.readLifetimeBudget(missing, policy, 'owner'), status(503));
      assert.deepEqual(readdirSync(otherDir), []);
      symlinkSync(f.path, missing);
      assert.throws(() => QuotaLedger.readLifetimeBudget(missing, policy, 'owner'), status(503));
    } finally {
      rmSync(otherDir, { recursive: true, force: true });
    }
    chmodSync(f.path, 0o644);
    assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, policy, 'owner'), status(503));
    chmodSync(f.path, 0o600);
    for (const candidate of [
      { ...policy, lifetimeUserCostMicros: undefined },
      { ...policy, lifetimeUserCostMicros: 0 },
      { ...policy, dbBytes: 4096 },
    ]) {
      assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, candidate, 'owner'), status(503));
    }
    for (const subject of ['', 'x'.repeat(201)]) {
      assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, policy, subject), status(503));
    }
    f.writer.pragma('user_version = 2');
    assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, policy, 'owner'), status(503));
    f.writer.pragma('user_version = 1');
    f.writer.pragma('application_id = 0');
    assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, policy, 'owner'), status(503));
    f.writer.pragma('application_id = 1145655601');
    for (let i = 0; i < 3; i++) {
      insert(f.writer, 'owner', 'settled', 1);
    }
    assert.throws(
      () => QuotaLedger.readLifetimeBudget(f.path, { ...policy, maxRows: 2 }, 'owner'),
      status(503),
    );
    f.writer.prepare('DELETE FROM quota_attempt').run();
    insert(f.writer, 'owner', 'settled', Number.MAX_SAFE_INTEGER);
    insert(f.writer, 'owner', 'reserved', 1);
    assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, policy, 'owner'), status(503));
    f.writer.exec('DROP TABLE quota_attempt');
    assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, policy, 'owner'), status(503));
  } finally {
    f.close();
  }
});

test('passive reader has a bounded lock wait and works with read-only file permissions', () => {
  const f = fixture();
  try {
    f.writer.exec('BEGIN EXCLUSIVE');
    const start = performance.now();
    try {
      assert.throws(() => QuotaLedger.readLifetimeBudget(f.path, policy, 'owner'), status(503));
    } finally {
      f.writer.exec('ROLLBACK');
    }
    assert.ok(
      performance.now() - start < 1000,
      'read contention must not use the multi-second writable default',
    );
    chmodSync(f.path, 0o400);
    assert.equal(QuotaLedger.readLifetimeBudget(f.path, policy, 'owner').remainingMicros, 10_000_000);
  } finally {
    f.close();
  }
});

test('runtime passive accessor reads current quota configuration without writable ledger allocation', (t) => {
  const keys = Object.keys(environment),
    previous = keys.map((key) => process.env[key]);
  const f = fixture(),
    runtime = new LlmQuotaRuntime();
  const read = QuotaLedger.readLifetimeBudget;
  try {
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    const writable = t.mock.method(runtime, 'ledger', () => assert.fail('no writable ledger'));
    const passive = t.mock.method(
      QuotaLedger,
      'readLifetimeBudget',
      (path: string, current: QuotaPolicy, subject: string) => {
        assert.equal(path, '/auth/llm-usage.sqlite');

        return read(f.path, current, subject);
      },
    );
    assert.equal(runtime.accountLifetimeBudget('owner').limitMicros, 10_000_000);
    process.env.LLM_QUOTA_LIFETIME_USER_COST_MICROS = '5000000';
    assert.equal(runtime.accountLifetimeBudget('owner').limitMicros, 5_000_000);
    const calls = passive.mock.callCount();
    for (const value of [undefined, '0', 'bad']) {
      if (value === undefined) {
        delete process.env.LLM_QUOTA_LIFETIME_USER_COST_MICROS;
      } else {
        process.env.LLM_QUOTA_LIFETIME_USER_COST_MICROS = value;
      }

      assert.throws(() => runtime.accountLifetimeBudget('owner'), status(503));
    }
    process.env.LLM_QUOTA_ENABLED = 'false';
    assert.throws(() => runtime.accountLifetimeBudget('owner'), status(503));
    assert.equal(passive.mock.callCount(), calls + 1, 'missing cap is rejected by the passive accessor');
    assert.equal(writable.mock.callCount(), 0);
  } finally {
    runtime.onModuleDestroy();
    f.close();
    keys.forEach((key, i) => {
      if (previous[i] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[i];
      }
    });
  }
});

test('service fences the server owner after asynchronous success AND failure, never fabricating unknown auth', async () => {
  for (const fail of [false, true]) {
    let owner: string | null = 'server-owner',
      finish!: () => void,
      reads = 0;
    const auth = {
      userForToken: (token: string) => {
        assert.equal(token, 'cookie-token');

        return owner ? { id: owner, email: 'unused@example.invalid' } : null;
      },
    } as unknown as AuthStore;
    const quotas = {
      accountLifetimeBudget: async (subject: string) => {
        reads++;
        assert.equal(subject, 'server-owner');
        await new Promise<void>((resolve) => {
          finish = resolve;
        });

        if (fail) {
          throw new Error('private-path/provider-secret');
        }

        return { limitMicros: 10, usedMicros: 2, heldMicros: 1, remainingMicros: 7 };
      },
    } as unknown as LlmQuotaRuntime;
    const service = new AccountLlmUsageService(auth, quotas);
    const revoked = service.usage('cookie-token');
    owner = null;
    finish();
    await assert.rejects(revoked, status(401));
    owner = 'server-owner';
    const changed = service.usage('cookie-token');
    owner = 'other-owner';
    finish();
    await assert.rejects(changed, status(401));
    owner = null;
    await assert.rejects(service.usage('cookie-token'), status(401));
    assert.equal(reads, 2);
  }
});

test('service sanitizes quota failures but keeps auth failures outside the available:false fallback', async () => {
  let brokenAuth = false,
    calls = 0;
  const auth = {
    userForToken: () => {
      if (brokenAuth) {
        throw new Error('/private/auth.sqlite secret');
      }

      return { id: 'server-owner', email: 'never-serialize@example.invalid' };
    },
  } as unknown as AuthStore;
  const quotas = {
    accountLifetimeBudget: () => {
      calls++;
      throw new HttpException('provider secret /private/llm-usage.sqlite', 418);
    },
  } as unknown as LlmQuotaRuntime;
  const service = new AccountLlmUsageService(auth, quotas);
  assert.deepEqual(await service.usage('cookie-token'), {
    subject: 'server-owner',
    available: false,
    reason: 'unavailable',
  });
  brokenAuth = true;
  await assert.rejects(
    service.usage('cookie-token'),
    (error) =>
      status(503)(error) &&
      JSON.stringify((error as HttpException).getResponse()) === '{"errorCode":"AUTH_UNAVAILABLE"}',
  );
  assert.equal(calls, 1);
});
