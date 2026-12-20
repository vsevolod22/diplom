import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { before, after, mock } from 'node:test';
import { EventEmitter } from 'node:events';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import net from 'node:net';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import type { IncomingMessage, ServerResponse } from 'node:http';
import Database from 'better-sqlite3';
import { HttpException, NotFoundException } from '@nestjs/common';
import { AuthStore } from '../../auth/auth.store.js';
import { BrowserIdentity } from '../browser-identity.js';
import { LlmController } from '../llm.controller.js';
import { LlmRuntime, LlmService } from '../llm.service.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HistoryStore } from '../history-store.js';
import { HISTORY, hashValue } from '../history-contract.js';
import { registerHistoryIngress } from '../history-ingress.js';
import { QuotaLedger } from '../quota-ledger.js';
import type { LlmQuotaRuntime } from '../quota-runtime.js';
import type { ReportReader, ReportContext } from '../report-context.js';
import type { Identity } from '../../security/identity.js';
import { MODULEAPI_ENDPOINT } from '../moduleapi-policy.js';
import {
  moduleApiBackendConfiguration as configuration,
  moduleApiBackendQuota as quota,
  moduleApiBackendKey as key,
  moduleApiBackendReport as report,
  moduleApiBackendResponse as response,
} from './moduleapi-backend.fixture.js';
import { fixtureChatGrant, fixtureChatPolicy } from './public-chat-consent.fixture.js';

// Controller invocation is in-process, not a claimed HTTP socket/Nest-router test.
// The report projection/owner lookup is an explicit fixture; auth, ingress, service,
// provider, accounting, storage, and publication guards are production objects.
let ambient: NodeJS.ProcessEnv;
before(() => {
  ambient = process.env;
  process.env = { TSX_DISABLE_CACHE: '1' };
  const denied = () => {
    throw new Error('release-final forbids real network');
  };
  mock.method(net.Socket.prototype, 'connect', denied);
  mock.method(net.Server.prototype, 'listen', denied);
  mock.method(dns, 'lookup', denied);
  mock.method(dns, 'resolve', denied);
  mock.method(globalThis, 'fetch', denied);
  syncBuiltinESMExports();
});
after(() => {
  process.env = ambient;
});
const code = (expected: string) => (error: unknown) =>
  error instanceof HttpException && (error.getResponse() as { errorCode?: string }).errorCode === expected;
const httpError = (error: unknown) => error instanceof HttpException;
const fingerprint = (paths: string[]) =>
  paths.flatMap((path) =>
    ['', '-wal', '-shm', '-journal'].map((suffix) => {
      const file = path + suffix;

      return [
        suffix,
        existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : null,
      ];
    }),
  );

async function fixture() {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'release-final-ai-8c2e-')));
  const historyPath = join(directory, 'llm-history.sqlite'),
    quotaPath = join(directory, 'llm-usage.sqlite');
  const origin = 'http://127.0.0.1:8081' as const;
  Object.assign(process.env, {
    AUTH_DB_PATH: join(directory, 'auth.sqlite'),
    SCAN_LEDGER_PATH: join(directory, 'unused-scanner.sqlite'),
    AUTH_ORIGIN: origin,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
    LLM_HISTORY_ENABLED: 'true',
    LLM_HISTORY_REVISION: HISTORY.version,
    LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
    LLM_QUOTA_ENABLED: 'true',
  });
  new HistoryStore(historyPath, true).close(); // Fresh schema5; no migration helpers.
  let auth = new AuthStore(),
    ledger = new QuotaLedger(quotaPath, quota, Date.now, true);
  const owner = await auth.register(
    'release-final-owner@example.invalid',
    'synthetic-release-final-password',
  );
  const foreign = await auth.register(
    'release-final-foreign@example.invalid',
    'synthetic-release-final-password',
  );
  assert.ok(owner && foreign);
  let cookie = `demo_session=${auth.createSession(owner.id)}`;
  const foreignCookie = `demo_session=${auth.createSession(foreign.id)}`;
  let current: ReturnType<typeof configuration> | null = configuration('release-final-8c2e');
  let currentReport: ReportContext = structuredClone(report);
  let mode: 'valid' | 'unknown' | 'invalid' | 'http429' = 'valid';
  let sends = 0,
    credentials = 0,
    quotaOpens = 0;
  let beforeGuard: (() => void) | undefined, afterSend: (() => void) | undefined;
  const rows = () => {
    const db = new Database(quotaPath, { readonly: true, fileMustExist: true });
    try {
      return db.prepare('SELECT * FROM quota_attempt ORDER BY rowid').all() as {
        id: string;
        state: string;
        cost: number;
        input: number;
        output: number;
        reserve_cost: number;
        request_hash: string;
      }[];
    } finally {
      db.close();
    }
  };
  const stored = () => {
    const db = new Database(historyPath, { readonly: true, fileMustExist: true });
    try {
      return ['history_meta', 'history_head', 'history_completion_space', 'llm_summary'].map((table) =>
        db.prepare(`SELECT rowid,* FROM ${table} ORDER BY rowid`).all(),
      );
    } finally {
      db.close();
    }
  };
  const runtime = new LlmRuntime(true, {
    environment: () => ({ LLM_PROVIDER: 'moduleapi' }),
    moduleApiConfiguration: () => current,
    quotaPolicy: () => quota,
    configuration: () => assert.fail('ModuleAPI must not inspect direct OpenAI configuration'),
    moduleApiCredentialReady: () => true,
    moduleApiCredential: () => {
      credentials++;

      return key;
    },
    moduleApiTransport: () => ({
      async sendGuarded(endpoint, init, guard) {
        assert.equal(endpoint, MODULEAPI_ENDPOINT);
        assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${key}`);
        assert.equal(rows().at(-1)!.state, 'reserved');
        assert.equal(
          rows().at(-1)!.request_hash,
          createHash('sha256').update(String(init.body)).digest('hex'),
        );
        const input = JSON.parse(JSON.parse(String(init.body)).messages[1].content);
        const db = new Database(historyPath, { readonly: true, fileMustExist: true });
        try {
          const table = input.report ? 'history_completion_space' : 'llm_summary';
          const where = input.report
            ? ''
            : " WHERE json_extract(content,'$.version')='durable-summary-reservation-v1'";
          assert.equal((db.prepare(`SELECT count(*) n FROM ${table}${where}`).get() as { n: number }).n, 1);
        } finally {
          db.close();
        }
        beforeGuard?.();
        guard(() => {
          assert.equal(rows().at(-1)!.state, 'dispatched');
          sends++;
        });
        afterSend?.();

        if (mode === 'http429') {
          return new Response('SYNTHETIC_PRIVATE_BODY', { status: 429 });
        }

        return response(input.report ? 'chat' : 'summary', mode);
      },
    }),
  });
  runtime.provider = () => assert.fail('no OpenRouter fallback');
  const read = (identity: Identity, scanId: string) => {
    if (identity.subject !== owner.id || scanId !== currentReport.scanId) {
      throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
    }

    return currentReport;
  };
  const reports = {
    read,
    withSummaryReport: <T>(identity: Identity, id: string, action: (r: ReportContext) => T) =>
      action(read(identity, id)),
  } as unknown as ReportReader;
  const quotas = {
    ledger: () => {
      quotaOpens++;

      return ledger;
    },
  } as LlmQuotaRuntime;
  let history = new HistoryRuntime(historyPath);
  let service = new LlmService(reports, runtime, quotas, auth, origin, history);
  let controller = new LlmController(new BrowserIdentity(auth, origin), service);
  const body = () => ({
    intent: 'explicit',
    reportVersion: currentReport.reportVersion,
    consent: { accepted: true, policyVersion: runtime.resolve()!.version },
  });
  const request = (payload: unknown = body(), token = cookie, chat = false) => {
    const data = Buffer.from(JSON.stringify(payload));
    const req = Object.assign(new EventEmitter(), {
      method: 'POST',
      url: `/api/v1/browser/scans/${report.scanId}/llm/${chat ? 'chat' : 'summary'}`,
      headers: {
        cookie: token,
        origin,
        'content-type': 'application/json',
        'content-length': String(data.length),
        accept: 'application/json',
      },
      socket: { remoteAddress: '127.0.0.1', destroy() {} },
      body: payload,
      resume() {},
    });

    if (chat) {
      let ingress!: (...args: unknown[]) => void;
      registerHistoryIngress({
        use: (fn: typeof ingress) => {
          ingress = fn;
        },
      } as unknown as Parameters<typeof registerHistoryIngress>[0]);
      let parsed = false;
      ingress(req, { writeHead: () => assert.fail('fixture ingress refused'), once() {}, end() {} }, () => {
        parsed = true;
      });
      req.emit('data', data);
      req.emit('end');
      assert.ok(parsed);
    }

    return req as unknown as IncomingMessage;
  };
  const sink = (onHead = () => {}) => {
    let status = 0,
      output = '';
    const res = Object.assign(new EventEmitter(), {
      writeHead(next: number) {
        onHead();
        status = next;

        return res;
      },
      end(data: string) {
        output = data;

        return res;
      },
    });

    return {
      res: res as unknown as ServerResponse,
      get status() {
        return status;
      },
      get output() {
        return output;
      },
    };
  };
  const summary = async (payload: unknown = body(), token = cookie, onHead = () => {}) => {
    const output = sink(onHead);
    await controller.summary(request(payload, token), output.res, report.scanId, payload);
    assert.equal(output.status, 200);

    return JSON.parse(output.output);
  };

  return {
    directory,
    historyPath,
    quotaPath,
    owner,
    foreignCookie,
    runtime,
    rows,
    stored,
    request,
    sink,
    body,
    summary,
    get service() {
      return service;
    },
    get controller() {
      return controller;
    },
    get ledger() {
      return ledger;
    },
    get history() {
      return history;
    },
    get auth() {
      return auth;
    },
    get cookie() {
      return cookie;
    },
    get counts() {
      return { sends, credentials, quotaOpens };
    },
    setMode(value: typeof mode) {
      mode = value;
    },
    before(value?: () => void) {
      beforeGuard = value;
    },
    after(value?: () => void) {
      afterSend = value;
    },
    rotate() {
      current = configuration('release-final-rotated');
    },
    disable() {
      current = null;
    },
    staleReport() {
      currentReport = { ...currentReport, reportVersion: 'd'.repeat(64) };
    },
    revoke() {
      auth.revoke(cookie.slice('demo_session='.length));
    },
    reopen() {
      service.onModuleDestroy();
      ledger.close();
      auth.onModuleDestroy();
      ledger = new QuotaLedger(quotaPath, quota);
      auth = new AuthStore();
      cookie = `demo_session=${auth.createSession(owner.id)}`;
      history = new HistoryRuntime(historyPath);
      service = new LlmService(reports, runtime, quotas, auth, origin, history);
      controller = new LlmController(new BrowserIdentity(auth, origin), service);
    },
    close() {
      service.onModuleDestroy();
      ledger.close();
      auth.onModuleDestroy();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

test(
  'release-final: controller summary/chat commit before first byte; full object restart and fresh process GET-only recovery',
  { timeout: 20000 },
  async () => {
    const f = await fixture();
    try {
      const summary = await f.summary(undefined, undefined, () => {
        assert.equal(f.rows().at(-1)!.state, 'settled');
        assert.equal(f.rows().at(-1)!.cost, 40);
        const other = new HistoryStore(f.historyPath);
        try {
          assert.deepEqual(
            other.readSummary(f.owner.id, report, f.runtime.resolve()!.summaryPolicy)?.hypotheses,
            [
              {
                kind: 'hypothesis',
                text: 'Сканер сообщил о находке;  требуется проверка.',
                citations: ['secret-0-1'],
              },
            ],
          );
        } finally {
          other.close();
        }
      });
      const head = f.history.readStore().readSnapshot(f.owner.id, report.scanId);
      const policyVersion = fixtureChatPolicy(f.service.history(), f.request(), report.scanId);
      const consent = fixtureChatGrant(f.auth, f.cookie.slice('demo_session='.length), policyVersion);
      const chatBody = {
        epoch: head.epoch,
        revision: head.revision,
        reportVersion: report.reportVersion,
        mutationId: randomUUID(),
        question: 'Что проверить вручную?',
        consent,
      };
      const req = f.request(chatBody, f.cookie, true),
        output = f.sink(() => {
          // Publication already holds the writer fence: the witness must be SELECT-only,
          // not a competing HistoryStore.readSnapshot BEGIN IMMEDIATE transaction.
          const db = new Database(f.historyPath, { readonly: true, fileMustExist: true });
          try {
            const row = db.prepare('SELECT content FROM history_head').get() as { content: string };
            assert.equal(JSON.parse(row.content).turns.at(-1).state, 'completed');
          } finally {
            db.close();
          }
          assert.equal(f.rows().at(-1)!.state, 'settled');
        });
      await f.controller.chat(req, output.res, report.scanId, chatBody);
      assert.equal(output.status, 200);
      const state = { rows: f.rows(), stored: f.stored() },
        counts = f.counts;
      const replay = f.sink();
      await f.controller.chat(req, replay.res, report.scanId, chatBody);
      assert.equal(replay.status, 200);
      assert.equal(f.counts.sends, 2);
      f.reopen();
      const read = f.sink();
      await f.controller.existingSummary(f.request(), read.res, report.scanId);
      assert.deepEqual(JSON.parse(read.output), summary);
      assert.deepEqual({ rows: f.rows(), stored: f.stored() }, state);
      assert.deepEqual(f.counts, counts);
      const before = fingerprint([f.historyPath, f.quotaPath]);
      const child = `import assert from 'node:assert/strict';
      import {HistoryStore} from ${JSON.stringify(new URL('../history-store.ts', import.meta.url).href)};
      import {QuotaLedger} from ${JSON.stringify(new URL('../quota-ledger.ts', import.meta.url).href)};
      import {moduleApiBackendConfiguration as config,moduleApiBackendQuota as quota,moduleApiBackendReport as report} from ${JSON.stringify(new URL('./moduleapi-backend.fixture.ts', import.meta.url).href)};
      import {createModuleApiRuntime} from ${JSON.stringify(new URL('../provider-runtime.ts', import.meta.url).href)};
      const runtime=createModuleApiRuntime(config('release-final-8c2e'),quota,()=>assert.fail('GET must not construct provider'));
      const h=new HistoryStore(${JSON.stringify(f.historyPath)}),q=new QuotaLedger(${JSON.stringify(f.quotaPath)},quota);
      assert.equal(h.readSummary(${JSON.stringify(f.owner.id)},report,runtime.summaryPolicy).hypotheses.length,1);
      assert.equal(h.readSnapshot(${JSON.stringify(f.owner.id)},report.scanId).turns.at(-1).state,'completed');
      assert.equal(q.snapshot(${JSON.stringify(f.owner.id)},report.scanId).lifetimeBudget.usedMicros,80);
      h.close();q.close();console.log('fresh-process-recovery-pass');`;
      const result = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', child], {
        cwd: new URL('../../..', import.meta.url),
        env: { TSX_DISABLE_CACHE: '1', PATH: '/usr/bin:/bin', HOME: f.directory },
        timeout: 10000,
        encoding: 'utf8',
      });
      assert.match(result, /fresh-process-recovery-pass/);
      assert.deepEqual(fingerprint([f.historyPath, f.quotaPath]), before);
      assert.deepEqual({ rows: f.rows(), stored: f.stored() }, state);
    } finally {
      f.close();
    }
  },
);

for (const refusal of [
  'foreign',
  'anonymous',
  'consent',
  'stale-consent',
  'stale-report',
  'forged-owner',
  'cross-site',
  'config',
] as const) {
  test(`release-final: API-only ${refusal} refuses before quota/key/send/storage`, async () => {
    const f = await fixture();
    try {
      let payload: unknown = f.body(),
        token = f.cookie;
      const expected = {
        foreign: 'SCAN_NOT_FOUND',
        anonymous: 'UNAUTHORIZED',
        consent: 'LLM_CONSENT_REQUIRED',
        'stale-consent': 'LLM_STALE_POLICY',
        'stale-report': 'LLM_STALE_REPORT',
        'forged-owner': 'LLM_INVALID_REQUEST',
        'cross-site': 'INVALID_BROWSER_REQUEST',
        config: 'LLM_CONFIGURATION_UNAVAILABLE',
      }[refusal];

      if (refusal === 'foreign') {
        token = f.foreignCookie;
      }

      if (refusal === 'anonymous') {
        token = '';
      }

      if (refusal === 'consent') {
        payload = {
          ...f.body(),
          consent: { accepted: false, policyVersion: f.body().consent.policyVersion },
        };
      }

      if (refusal === 'stale-consent') {
        payload = { ...f.body(), consent: { accepted: true, policyVersion: 'a'.repeat(64) } };
      }

      if (refusal === 'stale-report') {
        payload = { ...f.body(), reportVersion: 'b'.repeat(64) };
      }

      if (refusal === 'forged-owner') {
        payload = { ...f.body(), owner: f.owner.id };
      }

      if (refusal === 'config') {
        f.disable();
      }

      const before = { rows: f.rows(), stored: f.stored() },
        output = f.sink();
      const req = f.request(payload, token);

      if (refusal === 'cross-site') {
        req.headers['sec-fetch-site'] = 'cross-site';
      }

      await assert.rejects(f.controller.summary(req, output.res, report.scanId, payload), code(expected));
      assert.equal(output.status, 0);
      assert.equal(output.output, '');
      assert.deepEqual(f.counts, { sends: 0, credentials: 0, quotaOpens: 0 });
      assert.deepEqual({ rows: f.rows(), stored: f.stored() }, before);
    } finally {
      f.close();
    }
  });
}

for (const phase of ['before-send', 'after-send', 'publication'] as const) {
  for (const guard of ['report', 'policy', 'session'] as const) {
    test(`release-final: ${guard} change at ${phase} never publishes stale success`, async () => {
      const f = await fixture();
      try {
        const change = () => {
          if (guard === 'report') {
            f.staleReport();
          } else if (guard === 'policy') {
            f.rotate();
          } else {
            f.revoke();
          }
        };

        if (phase === 'publication') {
          const publication = await f.service.summaryForBrowser(
            f.request(),
            report.scanId,
            f.body(),
            new AbortController().signal,
          );
          change();
          let published = false;
          assert.throws(
            () =>
              publication.write(() => {
                published = true;
              }),
            httpError,
          );
          assert.equal(published, false);
          assert.equal(f.rows()[0].state, 'settled');
          assert.equal(f.rows()[0].cost, 40);
          assert.equal(f.counts.sends, 1);
        } else {
          if (phase === 'before-send') {
            f.before(change);
          } else {
            f.after(change);
          }

          await assert.rejects(f.summary(), httpError);
          assert.equal(f.counts.sends, phase === 'before-send' ? 0 : 1);
          assert.equal(f.rows()[0].state, phase === 'before-send' ? 'released' : 'settled');
          assert.equal(f.rows()[0].cost, phase === 'before-send' ? 0 : 40);
        }
      } finally {
        f.close();
      }
    });
  }
}

for (const mode of ['unknown', 'http429', 'invalid', 'commit-failure'] as const) {
  test(`release-final: ${mode} preserves prior result, history and known/UNKNOWN liability across reopen`, async () => {
    const f = await fixture();
    try {
      const previous = await f.summary();
      const original = f.stored();

      if (mode === 'commit-failure') {
        const db = new Database(f.historyPath);
        try {
          db.exec(`CREATE TRIGGER release_final_commit_failure BEFORE UPDATE ON llm_summary
          WHEN json_extract(NEW.content,'$.version')='durable-summary-v1'
          BEGIN SELECT RAISE(ABORT,'synthetic commit failure'); END`);
        } finally {
          db.close();
        }
      } else {
        f.setMode(mode);
      }

      await assert.rejects(f.summary(), httpError);
      const last = f.rows().at(-1)!;
      assert.equal(last.state, mode === 'unknown' || mode === 'http429' ? 'dispatched' : 'settled');

      if (last.state === 'dispatched') {
        assert.ok(last.reserve_cost > 0);
        assert.equal(last.cost, last.reserve_cost, 'UNKNOWN retains the full estimated cost, not a refund');
      } else {
        assert.equal(last.cost, 40);
      }

      const before = { rows: f.rows(), stored: f.stored() },
        counts = f.counts;
      f.reopen();
      const output = f.sink();
      await f.controller.existingSummary(f.request(), output.res, report.scanId);
      assert.deepEqual(JSON.parse(output.output), previous);
      assert.deepEqual(f.stored().slice(0, 3), original.slice(0, 3));
      assert.deepEqual({ rows: f.rows(), stored: f.stored() }, before);
      assert.deepEqual(f.counts, counts);
      const view = f.ledger.snapshot(f.owner.id, report.scanId);
      assert.equal(view.lifetimeBudget!.heldMicros, last.state === 'dispatched' ? last.reserve_cost : 0);
      assert.equal(view.lifetimeBudget!.usedMicros, last.state === 'dispatched' ? 40 : 80);
      assert.doesNotMatch(output.output, /SYNTHETIC_PRIVATE_BODY|synthetic_moduleapi_backend|Bearer/);
    } finally {
      f.close();
    }
  });
}

test('release-final: missing is 404; corrupt store is 503 with no regeneration or quota change', async () => {
  const f = await fixture();
  try {
    await assert.rejects(
      f.controller.existingSummary(f.request(), f.sink().res, report.scanId),
      code('LLM_SUMMARY_MISSING'),
    );
    await f.summary();
    const db = new Database(f.historyPath);
    try {
      db.prepare('UPDATE llm_summary SET content_hash=?').run('0'.repeat(64));
    } finally {
      db.close();
    }
    const before = { rows: f.rows(), stored: f.stored() },
      counts = f.counts;
    f.reopen();
    await assert.rejects(
      f.controller.existingSummary(f.request(), f.sink().res, report.scanId),
      (error) => error instanceof HttpException && error.getStatus() === 503,
    );
    assert.deepEqual(f.counts, counts);
    assert.equal(hashValue(f.rows()), hashValue(before.rows));
    assert.deepEqual(f.stored(), before.stored);
  } finally {
    f.close();
  }
});
