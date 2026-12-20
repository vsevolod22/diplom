import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { Module, type ModuleMetadata, type Provider } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import Database from 'better-sqlite3';
import { PublicImageModule, configurePublicImageIngress } from '../../oci/public-image.module.js';
import { AuthStore } from '../../auth/auth.store.js';
import { AuthModule } from '../../auth/auth.module.js';
import { AccountLlmUsageService } from '../../auth/account-llm-usage.service.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { publicVulnerabilityFixture } from '../../scans/public-vulnerability.fixture.js';
import { CURRENT_DB_POLICY } from '../../worker/cve-db-policy.mjs';
import { ReportReader, type ReportContext } from '../report-context.js';
import { LlmRuntime, LlmService } from '../llm.service.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HistoryStore } from '../history-store.js';
import { HISTORY } from '../history-contract.js';
import { QuotaLedger } from '../quota-ledger.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import { PROVIDER_RUNTIME_OPTIONS, type ProviderRuntimeOptions } from '../provider-runtime.js';
import { createModuleApiPolicy, MODULEAPI_ENDPOINT, MODULEAPI_MODEL } from '../moduleapi-policy.js';
import { createOpenAiPolicy, OPENAI_ENDPOINT, OPENAI_MODEL } from '../openai-policy.js';
import { OpenRouterProvider, OPENROUTER_ENDPOINT } from '../openrouter-provider.js';
import { makeModuleApiTransport } from '../moduleapi-transport.js';
import { makeOpenAiTransport } from '../openai-transport.js';
import type { GuardedTransport } from '../openrouter-transport.js';
import { policyFromEnvironment } from '../policy.js';
import { fixtureEnv } from './fixtures.js';
import { quotaEnv } from './quota-fixtures.js';
import { moduleApiBackendSettings } from './moduleapi-backend.fixture.js';
import { openAiSettings, openAiPrompts } from './openai-core.fixture.js';
import { overrideProvider } from './summary-runtime.fixture.js';

export const QUALIFICATION_ROOT = resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  '../../../../../test-results/release-20261114-ai',
);
export const ORIGIN = 'http://127.0.0.1:8081'; // Header only: no listener or connection exists.
export const SYNTHETIC_KEY = 'synthetic_release_qualification_no_real_credential_20261114';
export type ProviderName = 'moduleapi' | 'openai' | 'openrouter';
export type Mode = 'valid' | 'unknown' | 'timeout' | 'bad-citation' | 'english' | 'overage' | 'http429';
export type Attempt = {
  id: string;
  state: string;
  input: number;
  output: number;
  cost: number;
  reserve_input: number;
  reserve_output: number;
  reserve_cost: number;
  request_hash: string;
  quota_policy: string;
};
export type MemoryResponse = {
  status: number;
  headers: Record<string, number | string | string[] | undefined>;
  text: string;
  json(): Record<string, unknown>;
};
export type Existing = {
  owner: string;
  cookie: string;
  otherCookie: string;
  ids: { main: string; second: string; foreign: string; empty: string };
};
export const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const pathFor = (id: string, endpoint: string) => `/api/v1/browser/scans/${id}/llm/${endpoint}`;

// Real IncomingMessage/ServerResponse + Nest/Express routing/parsers/filters, carried
// by an in-memory Duplex. No listen/connect, fetch or HTTP transport mock is used.
export function inject(
  app: NestExpressApplication,
  method: string,
  path: string,
  options: {
    body?: unknown;
    cookie?: string;
    headers?: Record<string, string>;
    beforeHead?: (status: number) => void;
  } = {},
): Promise<MemoryResponse> {
  const data = options.body === undefined ? undefined : Buffer.from(JSON.stringify(options.body));
  const socket = new Duplex({
    read() {},
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  Object.defineProperty(socket, 'remoteAddress', { value: '127.0.0.1' });
  const req = new IncomingMessage(socket as Socket);
  req.method = method;
  req.url = path;
  req.httpVersion = '1.1';
  req.headers = {
    host: 'qualification.invalid',
    ...(options.cookie ? { cookie: options.cookie } : {}),
    ...(data
      ? { origin: ORIGIN, 'content-type': 'application/json', 'content-length': String(data.length) }
      : {}),
    ...options.headers,
  };
  req.rawHeaders = Object.entries(req.headers).flatMap(([name, value]) => [name, String(value)]);
  const res = new ServerResponse(req),
    chunks: Buffer[] = [];
  res.shouldKeepAlive = false;
  res.assignSocket(socket as Socket);
  const head = res.writeHead,
    write = res.write,
    end = res.end;
  res.writeHead = ((...args: unknown[]) => {
    options.beforeHead?.(Number(args[0]));

    return Reflect.apply(head, res, args);
  }) as typeof res.writeHead;
  const capture = (chunk: unknown) => {
    if (typeof chunk === 'string' || chunk instanceof Uint8Array) {
      chunks.push(Buffer.from(chunk));
    }
  };
  res.write = ((...args: unknown[]) => {
    capture(args[0]);

    return Reflect.apply(write, res, args);
  }) as typeof res.write;
  res.end = ((...args: unknown[]) => {
    capture(args[0]);

    return Reflect.apply(end, res, args);
  }) as typeof res.end;

  return new Promise((done, reject) => {
    const timer = setTimeout(() => {
      socket.destroy();
      reject(
        Error(
          `memory HTTP deadline: ${method} ${path}; headers=${res.headersSent}; ended=${res.writableEnded}; finished=${res.writableFinished}`,
        ),
      );
    }, 5000);
    res.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    res.once('finish', () => {
      clearTimeout(timer);
      const text = Buffer.concat(chunks).toString('utf8');
      done({ status: res.statusCode, headers: res.getHeaders(), text, json: () => JSON.parse(text) });
      res.detachSocket(socket as Socket);
      socket.destroy();
    });
    app.getHttpAdapter().getInstance()(req, res);

    if (data) {
      req.push(data);
    }

    // Match the HTTP parser's completed-message flag before Readable auto-destroy.
    req.complete = true;
    req.push(null);
  });
}

function createQualificationDirectory() {
  mkdirSync(QUALIFICATION_ROOT, { recursive: true });

  return realpathSync(mkdtempSync(join(QUALIFICATION_ROOT, 'disposable-')));
}

export async function qualificationFixture(
  provider: ProviderName = 'moduleapi',
  options: {
    timeoutMs?: number;
    directory?: string;
    existing?: Existing;
    forbidGeneration?: boolean;
    quotaClock?: () => number;
    nativeTransport?: boolean;
  } = {},
) {
  const directory = options.directory ?? createQualificationDirectory();
  assert(directory.startsWith(QUALIFICATION_ROOT + '/'));
  const historyPath = join(directory, 'llm-history.sqlite'),
    quotaPath = join(directory, 'llm-usage.sqlite');
  const authPath = join(directory, 'auth.sqlite'),
    ledgerPath = join(directory, 'ledger.sqlite');
  Object.assign(process.env, {
    AUTH_DB_PATH: authPath,
    SCAN_LEDGER_PATH: ledgerPath,
    AUTH_ORIGIN: ORIGIN,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
    LLM_HISTORY_ENABLED: 'true',
    LLM_HISTORY_REVISION: HISTORY.version,
    LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
    SCAN_VULN_ENABLED: 'false',
    LLM_QUOTA_ENABLED: 'true',
  });

  if (!options.existing) {
    new HistoryStore(historyPath, true).close();
  }

  const paid = provider !== 'openrouter';
  const quota = quotaPolicyFromEnvironment(
    paid
      ? {
          ...quotaEnv,
          LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
          LLM_QUOTA_USER_COST_USD: undefined,
          LLM_QUOTA_SCAN_COST_USD: undefined,
          LLM_QUOTA_OBSERVATION_COST_USD: undefined,
          LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
          LLM_QUOTA_LIFETIME_USER_COST_MICROS: '5000000',
        }
      : quotaEnv,
  )!;
  assert(quota);
  const routerPolicy = policyFromEnvironment({
    ...fixtureEnv,
    LLM_FREE_ONLY: 'true',
    LLM_MODEL: 'dots-studio/dots-3-note-preview:free',
    LLM_PROVIDER_ALLOWLIST: 'atlas-cloud/fp8',
    LLM_RETENTION: 'no-training',
    LLM_REQUEST_BUDGET_USD: '0',
    LLM_INPUT_PRICE_PER_MILLION_USD: '0',
    LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
    LLM_REQUEST_PRICE_USD: '0',
    LLM_TIMEOUT_MS: String(options.timeoutMs ?? 5000),
    LLM_OUTPUT_TOKENS: '4096',
  })!;
  let revision = 'release-qualification-20261114',
    enabled = true,
    mode: Mode = 'valid';
  let sends = 0,
    credentials = 0,
    fallbacks = 0,
    aborted = 0;
  const wires: string[] = [],
    events: string[] = [];
  let beforeGuard: (() => void) | undefined, afterSend: (() => void) | undefined;
  const readRows = (): Attempt[] => {
    const db = new Database(quotaPath, { readonly: true, fileMustExist: true });
    try {
      return db.prepare('SELECT * FROM quota_attempt ORDER BY rowid').all() as Attempt[];
    } finally {
      db.close();
    }
  };
  const response = async (
    endpoint: string,
    init: RequestInit,
    guard: (send: () => undefined) => void,
  ): Promise<Response> => {
    assert(!options.forbidGeneration, 'fresh-process GET must never reach generation');
    assert.equal(
      endpoint,
      provider === 'moduleapi'
        ? MODULEAPI_ENDPOINT
        : provider === 'openai'
          ? OPENAI_ENDPOINT
          : OPENROUTER_ENDPOINT,
    );
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${SYNTHETIC_KEY}`);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    const body = String(init.body),
      wire = JSON.parse(body),
      context = JSON.parse(wire.messages[1].content),
      report = context.report ?? context;
    assert.equal(readRows().at(-1)!.state, 'reserved');
    assert.equal(readRows().at(-1)!.request_hash, sha(body));
    assert.doesNotMatch(
      body,
      /Synthetic advisory|CANARY|rawOutput|MODULE_API_KEY|OPENAI_API_KEY|authorization/i,
    );
    assert(!body.includes(SYNTHETIC_KEY));
    beforeGuard?.();
    guard(() => {
      assert.equal(readRows().at(-1)!.state, 'dispatched');
      sends++;
      wires.push(body);
      events.push('dispatch-committed');

      return undefined;
    });
    afterSend?.();

    if (mode === 'timeout') {
      return new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener(
          'abort',
          () => {
            aborted++;
            reject(Error('synthetic stalled boundary aborted'));
          },
          { once: true },
        );
      });
    }

    if (mode === 'http429') {
      return new Response('SYNTHETIC_PRIVATE_ERROR', { status: 429 });
    }

    const binding = {
      scanId: report.scanId,
      digest: report.digest,
      platform: report.platform,
      reportVersion: report.reportVersion,
    };
    const text =
      mode === 'english'
        ? 'The scanner reported a finding and further review is required.'
        : 'Сканер сообщил о находке; требуется проверка.';
    const citations = [mode === 'bad-citation' ? 'vuln-' + 'f'.repeat(64) : report.findings[0].findingId];
    const value = context.report
      ? { ...binding, text, citations }
      : { ...binding, hypotheses: [{ text, citations }] };
    const usage = {
      prompt_tokens: 20,
      completion_tokens: mode === 'overage' ? 257 : 10,
      total_tokens: mode === 'overage' ? 277 : 30,
      ...(paid ? {} : { cost: 0 }),
    };

    return new Response(
      JSON.stringify({
        model:
          provider === 'moduleapi'
            ? MODULEAPI_MODEL
            : provider === 'openai'
              ? OPENAI_MODEL
              : routerPolicy.model,
        ...(paid ? { service_tier: 'default' } : {}),
        ...(mode === 'unknown' ? {} : { usage }),
        choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } }],
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  };
  const moduleConfig = () => {
    if (!enabled) {
      return null;
    }

    const policy = createModuleApiPolicy(
      { ...moduleApiBackendSettings, revision, timeoutMs: options.timeoutMs ?? 5000 },
      openAiPrompts,
    )!;
    assert(policy);

    return {
      policy,
      maxConcurrent: 2,
      accountingRevision: 'synthetic-explicit-estimate-rates',
      spending: { userBudgetMicros: null, scanBudgetMicros: null },
    };
  };
  const openAiConfig = () => {
    if (!enabled) {
      return null;
    }

    const policy = createOpenAiPolicy(
      {
        ...openAiSettings,
        revision,
        monetaryLimit: 'uncapped',
        requestBudgetMicros: null,
        timeoutMs: options.timeoutMs ?? 5000,
      },
      openAiPrompts,
    )!;
    assert(policy);

    return {
      policy,
      maxConcurrent: 2,
      accountingRevision: 'synthetic-explicit-estimate-rates',
      spending: { userBudgetMicros: null, scanBudgetMicros: null },
    };
  };
  const transport = { sendGuarded: response };
  const runtimeOptions: ProviderRuntimeOptions = {
    environment: () => ({ LLM_PROVIDER: provider }),
    quotaPolicy: () => quota,
    configuration: () => (provider === 'openai' ? openAiConfig() : null),
    moduleApiConfiguration: () => (provider === 'moduleapi' ? moduleConfig() : null),
    credentialReady: () => true,
    moduleApiCredentialReady: () => true,
    credential: () => {
      credentials++;

      return SYNTHETIC_KEY;
    },
    moduleApiCredential: () => {
      credentials++;

      return SYNTHETIC_KEY;
    },
    transport: (policy) => (options.nativeTransport ? makeOpenAiTransport(policy, 2) : transport),
    moduleApiTransport: (policy) => (options.nativeTransport ? makeModuleApiTransport(policy, 2) : transport),
  };
  class FixtureRuntime extends LlmRuntime {
    override policy() {
      return enabled ? routerPolicy : null;
    }
    override provider() {
      if (paid) {
        fallbacks++;
        assert.fail('paid path must not fall back to OpenRouter');
      }

      credentials++;
      const guarded = Object.assign(
        (() => assert.fail('unguarded OpenRouter request')) as unknown as typeof fetch,
        { sendGuarded: response },
      ) as GuardedTransport;

      return new OpenRouterProvider(SYNTHETIC_KEY, guarded);
    }
    override credentialStatus() {
      return 'metadata-valid' as const;
    }
  }
  let app!: NestExpressApplication, ledger!: QuotaLedger;
  const start = async () => {
    ledger = new QuotaLedger(quotaPath, quota, options.quotaClock ?? Date.now, !options.existing && !app);
    const boundLedger = ledger;
    class FixtureQuotaRuntime extends LlmQuotaRuntime {
      override ledger() {
        return boundLedger;
      }
      override accountLifetimeBudget(subject: string) {
        return QuotaLedger.readLifetimeBudget(quotaPath, quota, subject);
      }
      override onModuleDestroy() {
        boundLedger.close();
      }
    }
    const quotaRuntime = new FixtureQuotaRuntime();
    // AuthModule owns and exports the one runtime. Override that owner rather
    // than adding a shadow provider that account usage would never receive.
    const FixtureAuthModule = overrideProvider(AuthModule, LlmQuotaRuntime, quotaRuntime);
    const imports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, PublicImageModule) as NonNullable<
      ModuleMetadata['imports']
    >;
    assert.equal(imports.filter((module) => module === AuthModule).length, 1);
    class QualificationModule {}
    const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, PublicImageModule) as Provider[];
    Module({
      imports: imports.map((module) => (module === AuthModule ? FixtureAuthModule : module)),
      controllers: Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, PublicImageModule),
      providers: [
        ...providers.map((provider) =>
          typeof provider === 'object' && 'provide' in provider && provider.provide === HistoryRuntime
            ? { provide: HistoryRuntime, useValue: new HistoryRuntime(historyPath) }
            : provider === LlmRuntime
              ? { provide: LlmRuntime, useValue: new FixtureRuntime(true, runtimeOptions) }
              : provider,
        ),
        { provide: PROVIDER_RUNTIME_OPTIONS, useValue: runtimeOptions },
      ],
    })(QualificationModule);
    app = await NestFactory.create<NestExpressApplication>(QualificationModule, {
      logger: false,
      bodyParser: false,
      abortOnError: false,
    });
    configurePublicImageIngress(app);
    await app.init();
    assert.equal(app.getHttpServer().listening, false);
    const account = app.get(AccountLlmUsageService),
      publicLlm = app.get(LlmService),
      auth = app.get(AuthStore);
    assert.strictEqual(app.get(LlmQuotaRuntime), quotaRuntime);
    assert.strictEqual(app.select(FixtureAuthModule).get(LlmQuotaRuntime, { strict: true }), quotaRuntime);
    assert.strictEqual(Reflect.get(account, 'quotas'), quotaRuntime);
    assert.strictEqual(Reflect.get(publicLlm, 'quotas'), quotaRuntime);
    assert.strictEqual(Reflect.get(account, 'auth'), auth);
    assert.strictEqual(Reflect.get(publicLlm, 'auth'), auth);
    const modules = [...app.get(ModulesContainer).values()];
    assert.equal(modules.filter((module) => module.providers.has(LlmQuotaRuntime)).length, 1);
    assert.equal(modules.filter((module) => module.providers.has(AuthStore)).length, 1);
  };
  await start();
  let existing = options.existing;

  if (!existing) {
    const register = async (name: string) => {
      const res = await inject(app, 'POST', '/api/v1/auth/register', {
        body: { email: name + '@example.invalid', password: 'synthetic-qualification-password' },
      });
      assert.equal(res.status, 201, res.text);

      return { id: String(res.json().id), cookie: String(res.headers['set-cookie']).split(';')[0] };
    };
    const owner = await register('owner'),
      other = await register('foreign');
    const scans = app.get(LedgerStore).ledger!;
    const seed = (key: string, subject: string, empty = false) => {
      const report = publicVulnerabilityFixture();

      if (empty && report.vuln?.outcome === 'checked') {
        report.vuln.findings = [];
      }

      const id = scans.enqueue({
        ...report.receipt,
        subject,
        idempotencyKey: key,
        scope: 'image',
        checks: '["sbom","vuln"]',
        cvePolicy: CURRENT_DB_POLICY,
      }).scanId;
      const job = scans.claim()!;
      assert.equal(job.scanId, id);
      assert(scans.finishArchive(id, job.attempts, report, undefined, job.leaseToken));

      return id;
    };
    existing = {
      owner: owner.id,
      cookie: owner.cookie,
      otherCookie: other.cookie,
      ids: {
        main: seed('main', owner.id),
        second: seed('second', owner.id),
        foreign: seed('foreign', other.id),
        empty: seed('empty', owner.id, true),
      },
    };
  }

  const identity = { subject: existing.owner, scope: ['scan:read'] };
  const report = (id = existing!.ids.main): ReportContext => app.get(ReportReader).read(identity, id);
  const get = (endpoint: string, id = existing!.ids.main, cookie = existing!.cookie) =>
    inject(app, 'GET', pathFor(id, endpoint), { cookie });
  const accountUsage = (cookie = existing!.cookie) => inject(app, 'GET', '/api/v1/auth/ai-usage', { cookie });
  const post = (
    endpoint: string,
    body: unknown,
    extra: {
      id?: string;
      cookie?: string;
      headers?: Record<string, string>;
      beforeHead?: (status: number) => void;
    } = {},
  ) =>
    inject(app, 'POST', pathFor(extra.id ?? existing!.ids.main, endpoint), {
      body,
      cookie: extra.cookie ?? existing!.cookie,
      headers: extra.headers,
      beforeHead: extra.beforeHead,
    });
  const summaryBody = (id = existing!.ids.main) => ({
    intent: 'explicit',
    reportVersion: report(id).reportVersion,
    consent: { accepted: true, policyVersion: app.get(LlmRuntime).resolve()!.version },
  });
  const chatBody = async (grantRevision: string, id = existing!.ids.main) => {
    const response = await get('chat/context', id);
    assert.equal(response.status, 200, response.text);
    const value = response.json();

    return {
      epoch: value.epoch,
      revision: value.revision,
      reportVersion: value.reportVersion,
      mutationId: randomUUID(),
      question: 'Что проверить вручную?',
      consent: { accepted: true, policyVersion: value.policyVersion, grantRevision },
    };
  };
  const grantChat = async (id = existing!.ids.main) => {
    const cookie = existing!.cookie;
    const context = await get('chat/context', id);
    assert.equal(context.status, 200, context.text);
    const current = await inject(app, 'GET', '/api/v1/auth/chat-consent', { cookie });
    assert.equal(current.status, 200, current.text);
    const grant = {
      subject: existing!.owner,
      policyVersion: context.json().policyVersion,
      revision: current.json().revision,
    };
    const result = await inject(app, 'PUT', '/api/v1/auth/chat-consent', { cookie, body: grant });
    assert.equal(result.status, 200, result.text);
    const { revision, ...saved } = result.json();
    assert.deepEqual(saved, { subject: grant.subject, policyVersion: grant.policyVersion });
    assert.equal(typeof revision, 'string');
    assert.match(revision as string, /^[a-f0-9]{32}$/);

    return revision as string;
  };
  const paths = [authPath, ledgerPath, historyPath, quotaPath];
  const logical = () =>
    paths.map((path) => {
      const db = new Database(path, { readonly: true, fileMustExist: true });
      try {
        const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as {
          name: string;
        }[];

        return {
          path,
          schema: db.pragma('user_version', { simple: true }),
          tables: names.map(({ name }) => {
            const rows = db.prepare('SELECT * FROM "' + name.replaceAll('"', '""') + '"').all();

            return {
              name,
              rows: rows.length,
              hash: sha(JSON.stringify(rows.map((row) => JSON.stringify(row)).sort())),
            };
          }),
        };
      } finally {
        db.close();
      }
    });

  return {
    directory,
    historyPath,
    quotaPath,
    authPath,
    ledgerPath,
    paths,
    existing,
    report,
    get,
    accountUsage,
    post,
    summaryBody,
    chatBody,
    grantChat,
    rows: readRows,
    logical,
    get app() {
      return app;
    },
    get ledger() {
      return ledger;
    },
    get runtime() {
      return app.get(LlmRuntime);
    },
    get auth() {
      return app.get(AuthStore);
    },
    get service() {
      return app.get(LlmService);
    },
    get counters() {
      return { sends, credentials, fallbacks, aborted };
    },
    events,
    wires,
    setMode(value: Mode) {
      mode = value;
    },
    before(value?: () => void) {
      beforeGuard = value;
    },
    after(value?: () => void) {
      afterSend = value;
    },
    rotate() {
      revision += '-rotated';
    },
    disable() {
      enabled = false;
    },
    invalidateReport() {
      const db = new Database(ledgerPath, { fileMustExist: true });
      try {
        assert.equal(
          db.prepare('UPDATE scans SET terminal_at=terminal_at+1 WHERE id=?').run(existing!.ids.main).changes,
          1,
        );
      } finally {
        db.close();
      }
    },
    async restart() {
      await app.close();
      await start();
    },
    async close() {
      await app.close();
    },
  };
}
