import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException, NotFoundException } from '@nestjs/common';
import { AuthStore, REPORT_PREFERENCES_REVISION } from '../../auth/auth.store.js';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { LlmRuntime, LlmService } from '../llm.service.js';
import { HistoryStore } from '../history-store.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HISTORY } from '../history-contract.js';
import { QuotaLedger } from '../quota-ledger.js';
import type { LlmQuotaRuntime } from '../quota-runtime.js';
import type { ReportContext, ReportReader } from '../report-context.js';
import type { PreparedOperation, ProviderRuntimeSnapshot } from '../provider-runtime-contract.js';
import type { SummaryResponse } from '../summary-result-cache.js';
import { diagnose, diagnostic } from '../provider-diagnostic.js';
import {
  moduleApiBackendConfiguration as configuration,
  moduleApiBackendQuota as quota,
  moduleApiBackendKey as key,
  moduleApiBackendReport as report,
  moduleApiBackendResponse as response,
  moduleApiBackendDeferred as deferred,
} from './moduleapi-backend.fixture.js';

type Mode =
  | 'valid'
  | 'invalid-json'
  | 'invalid-shape'
  | 'unknown'
  | 'network'
  | '429'
  | 'grounding'
  | 'envelope-json';
const httpError = (value: unknown) => value instanceof HttpException;
const code = (expected: string) => (value: unknown) =>
  httpError(value) && (value.getResponse() as { errorCode?: string }).errorCode === expected;

// Only synthetic credentials, guarded in-memory responses and fresh OS-temp SQLite files.
async function fixture(t: TestContext, initialReport: ReportContext = report) {
  const dir = mkdtempSync(join(tmpdir(), 'summary-correction-service-')),
    origin = 'http://127.0.0.1:8081' as const;
  const path = join(dir, 'llm-history.sqlite'),
    quotaPath = join(dir, 'llm-usage.sqlite');
  const env = {
    AUTH_DB_PATH: join(dir, 'auth.sqlite'),
    AUTH_ORIGIN: origin,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
    LLM_HISTORY_ENABLED: 'true',
    LLM_HISTORY_REVISION: HISTORY.version,
    LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
  };
  const previousEnv = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);
  new HistoryStore(path, true).close();
  const auth = new AuthStore(),
    history = new HistoryRuntime(path),
    ledger = new QuotaLedger(quotaPath, quota, Date.now, true);
  const db = new Database(path),
    quotaDb = new Database(quotaPath, { readonly: true });
  const user = await auth.register(
    'summary-correction@example.invalid',
    'synthetic-correction-password-1234',
  );
  assert.ok(user);
  const token = auth.createSession(user.id);
  let currentReport = initialReport,
    reportAvailable = true,
    policyVersion: string | undefined;
  let provider: ProviderRuntimeSnapshot['provider'] = 'ModuleAPI',
    correctionEnabled = true,
    observe = true;
  let modes: Mode[] = ['invalid-json', 'valid'];
  let beforeGuard: ((index: number) => void) | undefined,
    afterSend: ((index: number) => void | Promise<void>) | undefined;
  let beforeCorrection: (() => void) | undefined, afterReserve: ((index: number) => void) | undefined;
  let afterObserved: (() => void) | undefined, replaceError: ((error: unknown) => unknown) | undefined;
  let delayRejection: Promise<void> | undefined;
  const rejectionReached = deferred(),
    operationFinished = deferred();
  const sends: { token: string; deadline: number; body: string; signal: AbortSignal }[] = [];
  const preparedReports: ReportContext[] = [],
    correctionReports: ReportContext[] = [],
    releases: string[] = [];
  const reservations: { id: string; hash: string; token: string; deadline: number }[] = [];
  const observations: string[] = [];
  const rows = () =>
    quotaDb
      .prepare('SELECT id,state,request_hash,input,output,cost,receipt FROM quota_attempt ORDER BY rowid')
      .all() as {
      id: string;
      state: string;
      request_hash: string;
      input: number;
      output: number;
      cost: number;
      receipt: string | null;
    }[];
  const stored = () => db.prepare('SELECT * FROM llm_summary ORDER BY scope').all();
  const chat = () =>
    ['history_meta', 'history_head', 'history_completion_space'].map((table) =>
      db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(),
    );
  const hold = () => {
    const row = db.prepare('SELECT content FROM llm_summary').get() as { content: string } | undefined;

    return row ? (JSON.parse(row.content) as { id: string; deadline: number; version: string }) : undefined;
  };
  let credentialReads = 0;
  const runtime = new LlmRuntime(true, {
    environment: () => ({ LLM_PROVIDER: 'moduleapi', MODULEAPI_MONETARY_LIMIT: 'uncapped' }),
    moduleApiConfiguration: () => configuration(),
    quotaPolicy: () => quota,
    moduleApiCredentialReady: () => true,
    moduleApiCredential: () => {
      credentialReads++;

      return key;
    },
    moduleApiTransport: () => ({
      async sendGuarded(_endpoint, init, guard) {
        const index = sends.length;
        beforeGuard?.(index);
        guard(() => {
          const held = hold()!;
          sends.push({
            token: held.id,
            deadline: held.deadline,
            body: String(init.body),
            signal: init.signal!,
          });

          return undefined;
        });
        await afterSend?.(index);
        const mode = modes[index] ?? 'valid';

        if (mode === 'network') {
          throw new Error('synthetic offline network failure');
        }

        if (mode === '429') {
          return new Response('{}', { status: 429, headers: { 'content-type': 'application/json' } });
        }

        if (mode === 'envelope-json') {
          return new Response('{', { headers: { 'content-type': 'application/json' } });
        }

        const envelope = await response(
          'summary',
          mode === 'unknown' ? 'unknown' : mode === 'invalid-shape' ? 'invalid' : 'valid',
        ).json();

        if (mode === 'invalid-json') {
          envelope.choices[0].message.content = '{"hypotheses":';
        }

        if (mode === 'grounding') {
          const value = JSON.parse(envelope.choices[0].message.content);
          value.hypotheses[0].text = 'Обнаружена уязвимость CVE-2099-12345.';
          envelope.choices[0].message.content = JSON.stringify(value);
        }

        return new Response(JSON.stringify(envelope), { headers: { 'content-type': 'application/json' } });
      },
    }),
  });
  const resolve = runtime.resolve.bind(runtime);
  function wrap(
    prepared: PreparedOperation<SummaryResponse>,
    index: number,
  ): PreparedOperation<SummaryResponse> {
    return {
      ...prepared,
      reserveAttempt(boundLedger, binding) {
        const attempt = prepared.reserveAttempt(boundLedger, binding),
          held = hold()!;
        reservations.push({
          id: attempt.id,
          hash: binding.requestHash,
          token: held.id,
          deadline: held.deadline,
        });
        afterReserve?.(index);

        return {
          ...attempt,
          release() {
            releases.push(attempt.id);
            attempt.release();
          },
          async generate(signal, fence, observed, dispatched) {
            try {
              return await attempt.generate(
                signal,
                fence,
                (receipt) => {
                  observations.push(attempt.id);

                  if (observe) {
                    observed(receipt);
                  }

                  afterObserved?.();
                },
                dispatched,
              );
            } catch (error) {
              rejectionReached.resolve();

              if (delayRejection) {
                await delayRejection;
              }

              throw replaceError ? replaceError(error) : error;
            } finally {
              operationFinished.resolve();
            }
          },
        };
      },
    };
  }

  t.mock.method(runtime, 'resolve', () => {
    const base = resolve()!;

    return {
      ...base,
      provider,
      ...(policyVersion ? { version: policyVersion } : {}),
      prepareSummary(selected: ReportContext) {
        preparedReports.push(selected);

        return wrap(base.prepareSummary(selected), 0);
      },
      prepareSummaryCorrection: correctionEnabled
        ? (selected: ReportContext) => {
            correctionReports.push(selected);
            beforeCorrection?.();
            assert.ok(
              base.prepareSummaryCorrection,
              'provider agent must expose the agreed ModuleAPI correction contract',
            );

            return wrap(base.prepareSummaryCorrection(selected), 1);
          }
        : undefined,
    };
  });
  const read = () => {
    if (!reportAvailable) {
      throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
    }

    return currentReport;
  };
  const reports = {
    read,
    withSummaryReport: <T>(_identity: unknown, _scanId: string, action: (value: ReportContext) => T) =>
      action(read()),
  } as unknown as ReportReader;
  const service = new LlmService(
    reports,
    runtime,
    { ledger: () => ledger } as LlmQuotaRuntime,
    auth,
    origin,
    history,
  );
  const snapshot = runtime.resolve()!;
  const body = {
    intent: 'explicit',
    reportVersion: report.reportVersion,
    consent: { accepted: true, policyVersion: snapshot.version },
  };
  const request = {
    headers: {
      cookie: `demo_session=${token}`,
      origin,
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(JSON.stringify(body))),
    },
    socket: { remoteAddress: '127.0.0.1' },
  };
  const generate = (signal = new AbortController().signal, intent = 'explicit') =>
    service.summaryForBrowser(request, report.scanId, { ...body, intent }, signal);
  const secondSession = auth.sessionForToken(auth.createSession(user.id))!;
  const setAutomation = (autoSummary: boolean) =>
    auth.putReportPreferences(secondSession, {
      subject: user.id,
      language: 'original',
      autoSummary,
      revision: REPORT_PREFERENCES_REVISION,
    });

  return {
    service,
    runtime,
    auth,
    history,
    ledger,
    db,
    quotaDb,
    snapshot,
    user,
    request,
    generate,
    rows,
    stored,
    chat,
    hold,
    sends,
    reservations,
    releases,
    observations,
    preparedReports,
    correctionReports,
    rejectionReached,
    operationFinished,
    setAutomation,
    get credentialReads() {
      return credentialReads;
    },
    setModes(value: Mode[]) {
      modes = value;
    },
    setBeforeGuard(value: typeof beforeGuard) {
      beforeGuard = value;
    },
    setAfterSend(value: typeof afterSend) {
      afterSend = value;
    },
    setBeforeCorrection(value: typeof beforeCorrection) {
      beforeCorrection = value;
    },
    setAfterReserve(value: typeof afterReserve) {
      afterReserve = value;
    },
    setAfterObserved(value: typeof afterObserved) {
      afterObserved = value;
    },
    setReplaceError(value: typeof replaceError) {
      replaceError = value;
    },
    setDelayRejection(value: Promise<void>) {
      delayRejection = value;
    },
    setObserve(value: boolean) {
      observe = value;
    },
    setCorrection(value: boolean) {
      correctionEnabled = value;
    },
    setProvider(value: typeof provider) {
      provider = value;
    },
    rotatePolicy() {
      policyVersion = 'd'.repeat(64);
    },
    rotateReport() {
      currentReport = { ...report, reportVersion: 'e'.repeat(64) };
    },
    removeReport() {
      reportAvailable = false;
    },
    revoke() {
      auth.revoke(token);
    },
    close() {
      service.onModuleDestroy();
      auth.onModuleDestroy();
      db.close();
      quotaDb.close();
      ledger.close();
      for (const [name, value] of Object.entries(previousEnv)) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('summary correction makes exactly two independently accounted attempts with one selected report, token and deadline; commits before publication', async (t) => {
  const f = await fixture(t);
  try {
    const chat = f.chat();
    f.setAutomation(true);
    const publication = await f.generate(undefined, 'automatic');
    assert.equal(f.sends.length, 2);
    assert.equal(f.reservations.length, 2);
    assert.equal(f.preparedReports.length, 1);
    assert.equal(f.correctionReports.length, 1);
    assert.strictEqual(f.correctionReports[0], f.preparedReports[0], 'never reselect or drop context');
    assert.equal(f.reservations[0].token, f.reservations[1].token);
    assert.equal(f.reservations[0].deadline, f.reservations[1].deadline);
    assert.notEqual(f.reservations[0].id, f.reservations[1].id);
    assert.notEqual(f.reservations[0].hash, f.reservations[1].hash);
    assert.equal(f.sends[0].token, f.sends[1].token);
    assert.equal(f.sends[0].deadline, f.sends[1].deadline);
    assert.notEqual(f.sends[0].body, f.sends[1].body);
    assert.deepEqual(
      f.rows().map((row) => ({ state: row.state, input: row.input, output: row.output, cost: row.cost })),
      Array.from({ length: 2 }, () => ({ state: 'settled', input: 20, output: 10, cost: 40 })),
    );
    assert.notEqual(
      f.rows()[0].request_hash,
      f.rows()[1].request_hash,
      'distinct prepared hashes reach the durable ledger',
    );
    assert.ok(f.rows().every((row) => row.receipt !== null));
    assert.deepEqual(
      f.observations,
      f.reservations.map((attempt) => attempt.id),
      'each attempt observes and stores its own receipt',
    );
    assert.deepEqual(
      f.releases,
      f.reservations.map((attempt) => attempt.id),
      'release each quota attempt once, without refund',
    );
    assert.equal(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.usedMicros, 80);
    assert.deepEqual(
      f.history.summaryStore().readSummary(f.user.id, report, f.snapshot.summaryPolicy),
      publication.value,
    );
    let written = false;
    publication.write(() => {
      written = true;
    });
    assert.equal(written, true);
    const rows = f.rows(),
      stored = f.stored();
    f.service.readSummary(f.request, report.scanId).write(() => {});
    assert.deepEqual(f.rows(), rows);
    assert.deepEqual(f.stored(), stored);
    assert.equal(f.sends.length, 2);
    assert.deepEqual(f.chat(), chat);
  } finally {
    f.close();
  }
});

test('revoking automatic summary before the paid correction sends preserves the first charge and releases the unused hold', async (t) => {
  const f = await fixture(t);
  try {
    f.setAutomation(true);
    f.setBeforeGuard((index) => {
      if (index === 1) {
        f.setAutomation(false);
      }
    });
    await assert.rejects(f.generate(undefined, 'automatic'), code('LLM_PROVIDER_UNAVAILABLE'));
    assert.equal(f.sends.length, 1);
    assert.equal(f.reservations.length, 2);
    assert.deepEqual(f.observations, [f.reservations[0].id]);
    assert.equal(f.rows()[0].state, 'settled');
    assert.equal(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.usedMicros, 40);
    assert.deepEqual(f.stored(), []);
    f.setBeforeGuard(undefined);
    const manual = await f.generate();
    manual.write(() => {});
    assert.equal(f.sends.length, 2);
  } finally {
    f.close();
  }
});

test('public correction preserves the selected subset and whole-report metadata without reselecting', async (t) => {
  const findings: ReportContext['findings'] = [
    report.findings[0],
    ...Array.from({ length: 10 }, (_, index) => ({
      check: 'config' as const,
      findingId: `sha256:${(index + 1).toString(16).padStart(64, '0')}`,
      severity: 'MEDIUM' as const,
      ruleId: 'IMGCFG_USER_ROOT',
      classification: 'DEFAULT_ROOT',
      configDigest: `sha256:${'a'.repeat(64)}`,
      manifestDigest: `sha256:${'b'.repeat(64)}`,
      location: '/config/User',
    })),
  ];
  const current: ReportContext = {
    ...report,
    profile: PUBLIC_IMAGE_PROFILE,
    findings,
    findingCount: findings.length,
    requestedChecks: ['secret', 'config'],
    omittedEvidence:
      'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts',
    findingCounts: {
      byCheck: { secret: 1, vuln: null, config: 10, sbom: null },
      bySeverity: { UNKNOWN: 1, MEDIUM: 10 },
    },
    coverage: { ...report.coverage, config: { outcome: 'checked', findingCount: 10 } },
  };
  const f = await fixture(t, current);
  try {
    const result = await f.generate();
    assert.equal(f.sends.length, 2);
    assert.equal(f.preparedReports.length, 1);
    const selected = f.preparedReports[0];
    assert.strictEqual(f.correctionReports[0], selected);
    assert.equal(selected.findings.length, 9);
    assert.equal(selected.contextSelection!.omittedFindings, 2);
    assert.deepEqual(result.value.contextSelection, selected.contextSelection);
    assert.equal(result.value.findingCount, 11);
    assert.deepEqual(result.value.coverage, current.coverage);
    assert.deepEqual(result.value.findingCounts, current.findingCounts);
    result.write(() => {});
  } finally {
    f.close();
  }
});

for (const mode of ['invalid-shape', 'network', '429', 'unknown'] as const) {
  test(`second attempt ${mode} stops permanently; known usage releases capacity, UNKNOWN retains it`, async (t) => {
    const f = await fixture(t);
    try {
      f.setModes(['invalid-json', mode]);
      await assert.rejects(f.generate(), httpError);
      assert.equal(f.sends.length, 2);
      assert.equal(f.correctionReports.length, 1);
      assert.equal(f.rows()[0].state, 'settled');
      assert.equal(f.rows()[0].cost, 40);

      if (mode === 'invalid-shape') {
        assert.equal(f.rows()[1].state, 'settled');
        assert.deepEqual(f.stored(), []);
      } else {
        const held = f.stored();
        assert.ok(f.hold()?.id);
        await assert.rejects(f.generate(), code('LLM_HISTORY_CONFLICT'));
        assert.deepEqual(f.stored(), held);
        assert.equal(f.sends.length, 2);
        assert.ok(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.heldMicros > 0);
      }
    } finally {
      f.close();
    }
  });
}

test('correction quota failure preserves the first charge and releases capacity, with no second send or context shrink', async (t) => {
  const f = await fixture(t);
  try {
    const reserve = f.ledger.reserveModuleApi.bind(f.ledger);
    let count = 0;
    t.mock.method(f.ledger, 'reserveModuleApi', (...args: Parameters<typeof reserve>) => {
      if (++count === 2) {
        throw new HttpException({ errorCode: 'LLM_QUOTA_UNAVAILABLE' }, 503);
      }

      return reserve(...args);
    });
    await assert.rejects(f.generate(), code('LLM_QUOTA_UNAVAILABLE'));
    assert.equal(f.sends.length, 1);
    assert.equal(f.preparedReports.length, 1);
    assert.equal(f.correctionReports.length, 1);
    assert.deepEqual(
      f.rows().map((row) => ({ state: row.state, cost: row.cost })),
      [{ state: 'settled', cost: 40 }],
    );
    assert.deepEqual(f.stored(), []);
  } finally {
    f.close();
  }
});

test('overall timer expires during correction at the original deadline, not a fresh per-attempt timeout', async (t) => {
  const f = await fixture(t),
    reached = deferred(),
    barrier = deferred();
  try {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    f.setAfterSend(async (index) => {
      if (index === 0) {
        t.mock.timers.tick(3000);
      } else {
        reached.resolve();
        await barrier.promise;
      }
    });
    const completion = f.generate(),
      refused = assert.rejects(completion, (value) => {
        assert.deepEqual(diagnostic(value), { phase: 'deadline', reason: 'timeout' });

        return true;
      });
    await reached.promise;
    t.mock.timers.tick(2000);
    await refused;
    assert.equal(f.sends.length, 2);
    assert.equal(f.correctionReports.length, 1);
    assert.deepEqual(
      f.rows().map((row) => row.state),
      ['settled', 'dispatched'],
    );
    assert.ok(f.hold()?.id);
    assert.equal(f.rows()[0].cost, 40);
    barrier.resolve();
    await Promise.resolve();
  } finally {
    barrier.resolve();
    f.close();
  }
});

test('second invalid JSON stops at two calls, restores prior verified summary, and immediate subsequent POST has no storage conflict', async (t) => {
  const f = await fixture(t);
  try {
    f.setModes(['valid']);
    const prior = await f.generate();
    prior.write(() => {});
    const stored = f.stored(),
      chat = f.chat();
    f.sends.length = 0;
    f.setModes(['invalid-json', 'invalid-json']);
    await assert.rejects(f.generate(), (value) => {
      assert.deepEqual(diagnostic(value), { phase: 'content', reason: 'invalid_json' });

      return true;
    });
    assert.equal(f.sends.length, 2);
    assert.equal(f.correctionReports.length, 1);
    assert.deepEqual(f.stored(), stored);
    assert.deepEqual(f.chat(), chat);
    assert.deepEqual(f.service.readSummary(f.request, report.scanId).value, prior.value);
    assert.deepEqual(
      f.rows().map((row) => row.state),
      ['settled', 'settled', 'settled'],
    );
    f.setModes(['invalid-json', 'invalid-json', 'valid']);
    await f.generate();
    assert.equal(f.sends.length, 3, 'known-terminal failure did not leave a POST409 hold');
  } finally {
    f.close();
  }
});

for (const mode of ['invalid-shape', 'grounding', 'network', '429', 'unknown', 'envelope-json'] as const) {
  test(`summary ${mode} never corrects; only known terminal usage permits immediate next POST`, async (t) => {
    const f = await fixture(t);
    try {
      f.setModes([mode, 'valid']);
      await assert.rejects(f.generate(), httpError);
      assert.equal(f.sends.length, 1);
      assert.equal(f.correctionReports.length, 0);
      const known = mode === 'invalid-shape' || mode === 'grounding';

      if (known) {
        assert.equal(f.rows()[0].state, 'settled');
        assert.deepEqual(f.stored(), []);
        await f.generate();
        assert.equal(f.sends.length, 2);
        assert.equal(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.usedMicros, 80);
      } else {
        assert.ok(f.hold()?.id);
        const held = f.stored(),
          rows = f.rows();
        await assert.rejects(f.generate(), code('LLM_HISTORY_CONFLICT'));
        assert.deepEqual(f.stored(), held);
        assert.deepEqual(f.rows(), rows);
        assert.equal(f.sends.length, 1);
        assert.ok(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.heldMicros > 0);
      }
    } finally {
      f.close();
    }
  });
}

test('known-terminal invalid JSON without correction permits immediate next POST, without clock advance or refund', async (t) => {
  const f = await fixture(t);
  try {
    f.setCorrection(false);
    f.setModes(['invalid-json', 'valid']);
    await assert.rejects(f.generate(), (value) => {
      assert.deepEqual(diagnostic(value), { phase: 'content', reason: 'invalid_json' });

      return true;
    });
    assert.equal(f.sends.length, 1);
    assert.equal(f.rows()[0].state, 'settled');
    assert.equal(f.rows()[0].cost, 40);
    const publication = await f.generate();
    publication.write(() => {});
    assert.equal(f.sends.length, 2);
    assert.equal(f.correctionReports.length, 0);
    assert.deepEqual(
      f.rows().map((row) => ({ state: row.state, cost: row.cost })),
      [
        { state: 'settled', cost: 40 },
        { state: 'settled', cost: 40 },
      ],
    );
  } finally {
    f.close();
  }
});

for (const scenario of [
  'unobserved',
  'forged-diagnostic',
  'wrong-phase',
  'no-capability',
  'other-provider',
] as const) {
  test(`summary correction gate rejects ${scenario}`, async (t) => {
    const f = await fixture(t);
    try {
      if (scenario === 'unobserved') {
        f.setObserve(false);
      }

      if (scenario === 'forged-diagnostic') {
        f.setReplaceError(() =>
          Object.assign(new HttpException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502), {
            phase: 'content',
            reason: 'invalid_json',
          }),
        );
      }

      if (scenario === 'wrong-phase') {
        f.setReplaceError(() =>
          diagnose(new HttpException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502), 'json', 'invalid_json'),
        );
      }

      if (scenario === 'no-capability') {
        f.setCorrection(false);
      }

      if (scenario === 'other-provider') {
        f.setProvider('OpenAI');
      }

      await assert.rejects(f.generate(), httpError);
      assert.equal(f.sends.length, 1);
      assert.equal(f.correctionReports.length, 0);
      assert.equal(f.rows()[0].state, 'settled');

      if (scenario === 'unobserved') {
        assert.ok(f.hold()?.id);
        await assert.rejects(f.generate(), code('LLM_HISTORY_CONFLICT'));
      } else {
        assert.deepEqual(f.stored(), []);
      }
    } finally {
      f.close();
    }
  });
}

for (const stage of ['before-reserve', 'after-reserve', 'before-send', 'after-dispatch'] as const) {
  for (const change of ['auth', 'report', 'report-missing', 'policy', 'storage'] as const) {
    test(`correction rechecks ${change} ${stage}, never sends under stale authority`, async (t) => {
      const f = await fixture(t);
      try {
        const mutate = () => {
          if (change === 'auth') {
            f.revoke();
          }

          if (change === 'report') {
            f.rotateReport();
          }

          if (change === 'report-missing') {
            f.removeReport();
          }

          if (change === 'policy') {
            f.rotatePolicy();
          }

          if (change === 'storage') {
            const held = f.hold()!;
            f.history.summaryStore().releaseSummary(f.user.id, report.scanId, held.id);
            f.history.summaryStore().reserveSummary(f.user.id, report.scanId, held.deadline);
          }
        };

        if (stage === 'before-reserve') {
          f.setBeforeCorrection(mutate);
        }

        if (stage === 'after-reserve') {
          f.setAfterReserve((index) => {
            if (index === 1) {
              mutate();
            }
          });
        }

        if (stage === 'before-send') {
          f.setBeforeGuard((index) => {
            if (index === 1) {
              mutate();
            }
          });
        }

        if (stage === 'after-dispatch') {
          const dispatch = f.ledger.dispatchModuleApi.bind(f.ledger);
          let count = 0;
          t.mock.method(f.ledger, 'dispatchModuleApi', (...args: Parameters<typeof dispatch>) => {
            const result = dispatch(...args);

            if (++count === 2) {
              mutate();
            }

            return result;
          });
        }

        await assert.rejects(f.generate(), httpError);
        assert.equal(f.sends.length, 1);
        assert.equal(f.correctionReports.length, 1);
        assert.deepEqual(
          f.rows().map((row) => row.state),
          stage === 'before-reserve' ? ['settled'] : ['settled', 'released'],
        );
        assert.equal(f.rows()[0].cost, 40);

        if (change === 'storage' && stage !== 'after-dispatch') {
          assert.ok(f.hold()?.id, 'cleanup must not release a replacement token');
        } else {
          assert.deepEqual(
            f.stored(),
            [],
            'a replacement inside a rejected token transaction rolls back before cleanup',
          );
        }
      } finally {
        f.close();
      }
    });
  }
}

for (const stage of ['after-first-usage', 'before-correction-reserve', 'before-correction-send'] as const) {
  test(`original inclusive deadline is enforced ${stage}, without a renewed timeout`, async (t) => {
    const f = await fixture(t);
    try {
      const now = Date.now();
      let clock = now;
      t.mock.method(Date, 'now', () => clock);
      const expire = () => {
        clock = f.hold()!.deadline;
      };

      if (stage === 'after-first-usage') {
        f.setAfterObserved(expire);
      }

      if (stage === 'before-correction-reserve') {
        f.setBeforeCorrection(expire);
      }

      if (stage === 'before-correction-send') {
        f.setBeforeGuard((index) => {
          if (index === 1) {
            expire();
          }
        });
      }

      await assert.rejects(f.generate(), httpError);
      assert.equal(f.sends.length, 1);
      assert.deepEqual(
        f.rows().map((row) => row.state),
        stage === 'before-correction-send' ? ['settled', 'released'] : ['settled'],
      );
      assert.deepEqual(f.stored(), []);
      assert.equal(f.rows()[0].cost, 40);
    } finally {
      f.close();
    }
  });
}

for (const stage of ['storage-unwind', 'auth-unwind', 'busy-entry'] as const) {
  for (const offset of [-1, 0, 1]) {
    test(`correction final-send ${stage} at original deadline${offset >= 0 ? '+' : ''}${offset} preserves unsent versus UNKNOWN liability`, async (t) => {
      const f = await fixture(t);
      try {
        let clock = Date.now(),
          crossed = false;
        t.mock.method(Date, 'now', () => clock);
        const expire = () => {
          if (crossed) {
            return;
          }

          crossed = true;
          clock = f.hold()!.deadline + offset;
        };
        const finalDispatch = () =>
          f.reservations.length === 2 && f.sends.length === 1 && f.rows().at(-1)?.state === 'dispatched';

        if (stage === 'storage-unwind') {
          const store = f.history.summaryStore(),
            guard = store.guardSummaryReservation.bind(store);
          t.mock.method(store, 'guardSummaryReservation', (...args: Parameters<typeof guard>) => {
            guard(...args);

            if (finalDispatch()) {
              expire();
            }
          });
        } else if (stage === 'auth-unwind') {
          const guard = f.auth.guardSession.bind(f.auth);
          t.mock.method(f.auth, 'guardSession', function <
            T,
          >(snapshot: Parameters<typeof guard>[0], action: () => T, busyMs?: number): T {
            const result = guard(snapshot, action, busyMs);

            if (finalDispatch()) {
              expire();
            }

            return result;
          });
        } else {
          const busy = f.ledger.withBusyTimeout.bind(f.ledger);
          t.mock.method(f.ledger, 'withBusyTimeout', function <T>(busyMs: number, action: () => T): T {
            return busy(busyMs, () => {
              if (f.sends.length === 1 && f.rows().at(-1)?.state === 'reserved') {
                expire();
              }

              return action();
            });
          });
        }

        // If a send was entered, a network failure is UNKNOWN, not proof of non-send.
        f.setModes(['invalid-json', 'network']);
        await assert.rejects(f.generate(), httpError);
        assert.equal(crossed, true, 'the clock crosses only at the targeted synchronous boundary');
        assert.equal(
          f.sends.length,
          offset < 0 ? 2 : 1,
          'expiry is inclusive and never resets for correction',
        );
        assert.equal(f.credentialReads, stage === 'busy-entry' && offset >= 0 ? 1 : 2);
        assert.deepEqual(
          f.rows().map((row) => row.state),
          ['settled', offset < 0 ? 'dispatched' : 'released'],
        );
        assert.equal(f.rows()[0].cost, 40);

        if (offset < 0) {
          assert.ok(f.hold()?.id, 'entered send retains UNKNOWN storage hold');
          assert.ok(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.heldMicros > 0);
        } else {
          assert.deepEqual(
            f.stored(),
            [],
            'deadline refusal before send releases the exact owned storage token',
          );
          assert.equal(f.rows()[1].cost, 0);
          assert.equal(f.rows()[1].receipt, null);
          assert.equal(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.heldMicros, 0);
        }
      } finally {
        f.close();
      }
    });
  }
}

test('expiry while the outer send guard unwinds never refunds a correction whose send was entered', async (t) => {
  const f = await fixture(t);
  try {
    let clock = Date.now(),
      crossed = false;
    t.mock.method(Date, 'now', () => clock);
    const busy = f.ledger.withBusyTimeout.bind(f.ledger);
    t.mock.method(f.ledger, 'withBusyTimeout', function <T>(busyMs: number, action: () => T): T {
      const result = busy(busyMs, action);

      if (!crossed && f.sends.length === 2) {
        crossed = true;
        clock = f.hold()!.deadline;
      }

      return result;
    });
    f.setModes(['invalid-json', 'network']);
    await assert.rejects(f.generate(), httpError);
    assert.equal(crossed, true);
    assert.equal(f.sends.length, 2);
    assert.deepEqual(
      f.rows().map((row) => row.state),
      ['settled', 'dispatched'],
    );
    assert.equal(f.rows()[0].cost, 40);
    assert.ok(f.hold()?.id);
    assert.ok(f.ledger.snapshot(f.user.id, report.scanId).lifetimeBudget!.heldMicros > 0);
  } finally {
    f.close();
  }
});

test('caller abort after observed usage but before conclusive operation rejection retains UNKNOWN hold, even after late settlement', async (t) => {
  const f = await fixture(t),
    barrier = deferred();
  try {
    f.setDelayRejection(barrier.promise);
    const controller = new AbortController(),
      completion = f.generate(controller.signal),
      rejected = assert.rejects(completion, httpError);
    await f.rejectionReached.promise;
    assert.equal(
      f.rows()[0].state,
      'settled',
      'usage alone is insufficient while the operation remains in flight',
    );
    controller.abort();
    await rejected;
    assert.equal(f.sends.length, 1);
    assert.equal(f.correctionReports.length, 0);
    const held = f.stored();
    assert.ok(f.hold()?.id);
    barrier.resolve();
    await f.operationFinished.promise;
    await Promise.resolve();
    await assert.rejects(f.generate(), code('LLM_HISTORY_CONFLICT'));
    assert.deepEqual(f.stored(), held);
    assert.equal(f.rows()[0].cost, 40);
  } finally {
    barrier.resolve();
    f.close();
  }
});

test('abort before send makes no provider calls; abort after first observed rejection never corrects', async (t) => {
  const f = await fixture(t);
  try {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(f.generate(controller.signal), httpError);
    assert.equal(f.sends.length, 0);
    assert.deepEqual(f.rows(), []);
    assert.deepEqual(f.stored(), []);
    const next = new AbortController();
    f.setAfterObserved(() => next.abort());
    await assert.rejects(f.generate(next.signal), httpError);
    assert.equal(f.sends.length, 1);
    assert.equal(f.correctionReports.length, 0);
  } finally {
    f.close();
  }
});
