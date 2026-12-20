import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ModulesContainer, NestFactory } from '@nestjs/core';
import Database from 'better-sqlite3';
import { AppModule } from '../app.module.js';
import { NginxLocalModule } from '../oci/nginx-local.module.js';
import { PublicImageModule } from '../oci/public-image.module.js';
import { LlmRuntime, LlmService } from '../llm/llm.service.js';
import { LlmQuotaRuntime } from '../llm/quota-runtime.js';
import { QuotaLedger } from '../llm/quota-ledger.js';
import { quotaPolicyFromEnvironment, type QuotaPolicy } from '../llm/quota-policy.js';
import { quotaEnv } from '../llm/tests/quota-fixtures.js';
import { AccountLlmUsageService } from './account-llm-usage.service.js';
import { AuthModule } from './auth.module.js';
import { AuthStore } from './auth.store.js';

for (const module of [AppModule, NginxLocalModule, PublicImageModule]) {
  test(
    `${module.name} shares exactly one quota runtime across app lookup, LLM and passive account usage`,
    { timeout: 10000 },
    async (t) => {
      const dir = mkdtempSync(join(tmpdir(), 'account-quota-composition-'));
      const environment = {
        ...quotaEnv,
        LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
        LLM_QUOTA_USER_COST_USD: undefined,
        LLM_QUOTA_SCAN_COST_USD: undefined,
        LLM_QUOTA_OBSERVATION_COST_USD: undefined,
        LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
        LLM_QUOTA_LIFETIME_USER_COST_MICROS: '10000000',
        AUTH_DB_PATH: join(dir, 'auth.sqlite'),
        SCAN_LEDGER_PATH: join(dir, 'scans.sqlite'),
        AUTH_ORIGIN: 'https://composition.example.invalid',
        AUTH_ALLOW_INSECURE_LOCAL_HTTP: undefined,
        SCAN_BROWSER_ALLOWED_USER_IDS: undefined,
        SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: undefined,
        LLM_ENABLED: 'false',
        LLM_HISTORY_ENABLED: 'false',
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
      let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
      let quota: QuotaLedger | undefined, observer: Database.Database | undefined;
      try {
        const policy = quotaPolicyFromEnvironment()!,
          path = join(dir, 'llm-usage.sqlite');
        quota = new QuotaLedger(path, policy, Date.now, true);
        observer = new Database(path, { readonly: true, fileMustExist: true });
        const version = observer.pragma('data_version', { simple: true }),
          before = readFileSync(path);
        app = await NestFactory.create(module, { logger: false, abortOnError: false });
        const runtime = app.get(LlmQuotaRuntime),
          llm = app.get(LlmService),
          account = app.get(AccountLlmUsageService);
        assert.strictEqual(
          Reflect.get(llm, 'quotas'),
          runtime,
          'app.get fixture override must reach the LLM-injected runtime',
        );
        assert.strictEqual(
          Reflect.get(account, 'quotas'),
          runtime,
          'account accessor must use that same runtime',
        );
        assert.strictEqual(app.select(AuthModule).get(LlmQuotaRuntime, { strict: true }), runtime);
        const definitions = [...app.get(ModulesContainer).values()].filter((candidate) =>
          candidate.providers.has(LlmQuotaRuntime),
        );
        assert.equal(
          definitions.length,
          1,
          'there must be one provider definition, not only coincidentally equal lookups',
        );
        assert.strictEqual(definitions[0].providers.get(LlmQuotaRuntime)!.instance, runtime);

        // Preserve the app.get override seam without changing any generation fixture.
        const shared = quota;
        const writable = t.mock.method(runtime, 'ledger', () => shared);
        assert.strictEqual((Reflect.get(llm, 'quotas') as LlmQuotaRuntime).ledger(), shared);
        assert.strictEqual((Reflect.get(account, 'quotas') as LlmQuotaRuntime).ledger(), shared);
        assert.equal(writable.mock.callCount(), 2);
        const provider = t.mock.method(app.get(LlmRuntime), 'provider', () =>
          assert.fail('account usage must not open a provider'),
        );
        const read = QuotaLedger.readLifetimeBudget;
        const passive = t.mock.method(
          QuotaLedger,
          'readLifetimeBudget',
          (requested: string, current: QuotaPolicy, subject: string) => {
            assert.equal(requested, '/auth/llm-usage.sqlite');

            return read(path, current, subject);
          },
        );
        const auth = app.get(AuthStore),
          user = await auth.register('composition@example.invalid', 'synthetic-composition-password-1234');
        assert.ok(user);
        assert.deepEqual(await account.usage(auth.createSession(user.id)), {
          subject: user.id,
          available: true,
          lifetimeBudget: {
            limitMicros: 10_000_000,
            usedMicros: 0,
            heldMicros: 0,
            remainingMicros: 10_000_000,
          },
        });
        assert.equal(passive.mock.callCount(), 1);
        assert.equal(
          writable.mock.callCount(),
          2,
          'passive account read must not call the shared writable accessor',
        );
        assert.equal(provider.mock.callCount(), 0);
        assert.equal(observer.pragma('data_version', { simple: true }), version);
        assert.deepEqual(readFileSync(path), before);
      } finally {
        try {
          await app?.close();
        } finally {
          observer?.close();
          quota?.close();
          keys.forEach((key, i) => {
            if (previous[i] === undefined) {
              delete process.env[key];
            } else {
              process.env[key] = previous[i];
            }
          });
          rmSync(dir, { recursive: true, force: true });
        }
      }
    },
  );
}
