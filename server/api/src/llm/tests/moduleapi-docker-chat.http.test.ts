import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { buildResult } from '../../image-config/result.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { PublicImageModule, configurePublicImageIngress } from '../../oci/public-image.module.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HistoryStore } from '../history-store.js';
import { HISTORY, reportBinding, type ChatReply } from '../history-contract.js';
import type { HistoryContext } from '../history-context.js';
import { LlmRuntime } from '../llm.service.js';
import { MODULEAPI_LUNA_MODEL } from '../moduleapi-policy.js';
import { MODULEAPI_ESTIMATE_SOURCE } from '../provider-browser-contract.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { ReportReader } from '../report-context.js';
import { moduleApiBackendKey, moduleApiBackendQuota } from './moduleapi-backend.fixture.js';
import { FixtureQuotaLedger } from './quota-fixtures.js';
import { inject, ORIGIN, pathFor } from './release-qualification-20261114.fixture.js';

const providerEnv = {
  LLM_PROVIDER: 'moduleapi',
  MODULEAPI_ENABLED: 'true',
  MODULEAPI_MODEL: MODULEAPI_LUNA_MODEL,
  MODULEAPI_MONETARY_LIMIT: 'uncapped',
  MODULEAPI_ROUTING_APPROVED: 'true',
  MODULEAPI_RETENTION: 'unknown',
  MODULEAPI_POLICY_REVISION: 'docker-chat-offline',
  MODULEAPI_ACCOUNTING_REVISION: 'docker-chat-estimates',
  MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION: '1000000',
  MODULEAPI_OUTPUT_PRICE_MICROS_PER_MILLION: '2000000',
  MODULEAPI_TIMEOUT_MS: '5000',
  MODULEAPI_REQUEST_BYTES: '65536',
  MODULEAPI_RESPONSE_BYTES: '8192',
  MODULEAPI_INPUT_TOKENS: '65536',
  MODULEAPI_OUTPUT_TOKENS: '256',
  MODULEAPI_FINDINGS: '1000',
  MODULEAPI_MAX_CONCURRENT: '2',
};
const scoreDenial = 'Индекс безопасности в отчёте отсутствует.';
const scoreLimit =
  'В данных чата нет значения индекса безопасности. Я не могу подтвердить показанное в интерфейсе значение.';

test('Docker chat through configured ModuleAPI rejects bad new prose before history and NDJSON delivery', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'moduleapi-docker-chat-')));
  const localEnv = {
    AUTH_DB_PATH: join(dir, 'auth.sqlite'),
    SCAN_LEDGER_PATH: join(dir, 'scans.sqlite'),
    AUTH_ORIGIN: ORIGIN,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
    LLM_HISTORY_ENABLED: 'true',
    LLM_HISTORY_REVISION: HISTORY.version,
    LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
    SCAN_VULN_ENABLED: 'false',
  };
  const previous = Object.fromEntries(Object.keys(localEnv).map((name) => [name, process.env[name]]));
  Object.assign(process.env, localEnv);
  let app: NestExpressApplication | undefined, quota: FixtureQuotaLedger | undefined;
  const historyPath = join(dir, 'llm-history.sqlite');
  const history = new HistoryRuntime(historyPath);
  try {
    const quotaStore = new FixtureQuotaLedger(join(dir, 'llm-usage.sqlite'), moduleApiBackendQuota);
    quota = quotaStore;
    new HistoryStore(historyPath, true).close();
    const requests: { system: string; input: HistoryContext; stream: boolean }[] = [];
    let text = '',
      primary = '';
    const runtime = new LlmRuntime(true, {
      environment: () => providerEnv,
      quotaPolicy: () => moduleApiBackendQuota,
      moduleApiCredential: () => moduleApiBackendKey,
      moduleApiTransport: () => ({
        async sendGuarded(_endpoint, init, guard) {
          const wire = JSON.parse(String(init.body));
          const input: HistoryContext = JSON.parse(wire.messages[1].content);
          guard(() => {
            requests.push({ system: wire.messages[0].content, input, stream: wire.stream });

            return undefined;
          });

          return Response.json({
            model: MODULEAPI_LUNA_MODEL,
            usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  role: 'assistant',
                  content: JSON.stringify({
                    ...reportBinding(input.report),
                    candidates: [primary, text].map((answer) => ({
                      text: answer,
                      citations: [input.report.findings[0].findingId],
                    })),
                  }),
                },
              },
            ],
          });
        },
      }),
    });
    const application = await NestFactory.create<NestExpressApplication>(PublicImageModule, {
      logger: false,
      bodyParser: false,
      abortOnError: false,
    });
    app = application;
    app.get(LlmRuntime).resolve = () => runtime.resolve();
    app.get(LlmQuotaRuntime).ledger = () => quotaStore;
    app.get(HistoryRuntime).store = () => history.store();
    app.get(HistoryRuntime).readStore = () => history.readStore();
    configurePublicImageIngress(app);
    await app.init();
    const registration = await inject(app, 'POST', '/api/v1/auth/register', {
      body: { email: 'docker-chat@example.invalid', password: 'synthetic-docker-chat-password' },
    });
    assert.equal(registration.status, 201, registration.text);
    const owner = String(registration.json().id),
      cookie = String(registration.headers['set-cookie']).split(';')[0];
    const scans = app.get(LedgerStore).ledger!;
    const digest = `sha256:${'a'.repeat(64)}` as const;
    const { scanId } = scans.enqueue({
      subject: owner,
      idempotencyKey: 'docker-chat',
      registry: 'registry-1.docker.io',
      repository: 'example/application',
      digest,
      platform: 'linux/amd64',
      scope: 'image',
      checks: '["config"]',
    });
    const job = scans.claim()!;
    const config = buildResult(
      { outcome: 'checked' },
      { dockerfile: false, iac: false },
      {
        manifestDigest: digest,
        configDigest: `sha256:${'b'.repeat(64)}`,
        platform: { os: 'linux', architecture: 'amd64' },
      },
      'DEFAULT_ROOT',
    );
    assert(scans.finishCombined(scanId, job.attempts, [], config, job.leaseToken));
    const report = app.get(ReportReader).read({ subject: owner, scope: ['scan:read'] }, scanId);
    const saved = history.store(),
      head = saved.readSnapshot(owner, scanId),
      binding = reportBinding(report);
    const old = {
      id: randomUUID(),
      mutationId: randomUUID(),
      state: 'pending' as const,
      question: 'Где индекс безопасности?',
      report: binding,
      createdAt: Date.now(),
      inputHash: 'c'.repeat(64),
      requestHash: 'd'.repeat(64),
      consentPolicyVersion: 'e'.repeat(64),
    };
    const pending = saved.begin(owner, scanId, head.epoch, head.revision, old, {
      id: old.id,
      sessionId: 'f'.repeat(32),
      generation: 1,
      accessIncarnation: 'a'.repeat(32),
      deadline: Date.now() + 40_000,
      requestHash: old.requestHash,
      policyVersion: old.consentPolicyVersion,
    });
    const oldReply: ChatReply = {
      ...binding,
      kind: 'hypothesis',
      text: scoreDenial,
      sources: [{ ...binding, finding: report.findings[0] }],
    };
    saved.finish(owner, scanId, head.epoch, pending.revision, old.id, oldReply);

    const getContext = async () => {
      const response = await inject(application, 'GET', pathFor(scanId, 'chat/context'), { cookie });
      assert.equal(response.status, 200, response.text);

      return response.json();
    };
    const context = await getContext();
    const consent = await inject(app, 'GET', '/api/v1/auth/chat-consent', { cookie });
    const grant = await inject(app, 'PUT', '/api/v1/auth/chat-consent', {
      cookie,
      body: {
        subject: owner,
        policyVersion: context.policyVersion,
        revision: consent.json().revision,
      },
    });
    assert.equal(grant.status, 200, grant.text);
    assert.equal(grant.headers['x-chat-consent-source'], 'docker');
    const profile = await inject(app, 'GET', '/api/v1/auth/chat-consent', { cookie });
    assert.equal(profile.headers['x-chat-consent-source'], 'docker');
    const grantRevision = grant.json().revision;

    const cases = [
      {
        question: 'Что на самом деле проверено?',
        text: 'Реально проверены секреты, конфигурация и запуск образа с правами суперпользователя.',
        valid: false,
        ndjson: true,
      },
      {
        question: 'Как исправить?',
        text: 'В минимальном образе задайте в Докерфайле строку «ЮЗЕР сто».',
        valid: false,
        ndjson: false,
      },
      {
        question: 'Как исправить?',
        text: 'Задайте непривилегированного пользователя и проверьте метаданные пересобранного образа. Фактические права процесса этой проверкой не подтверждены.',
        valid: true,
        ndjson: true,
      },
      {
        question: 'Как проверить это?',
        text: 'После успешной проверки уязвимостей проверьте, что образ задаёт непривилегированного пользователя, процесс действительно запускается с правами суперпользователя, доступ к рабочим каталогам и файлам достаточен.',
        valid: false,
        ndjson: true,
      },
      {
        question: 'А что именно выявила конфигурация?',
        text: 'Секреты проверены и не обнаружены, конфигурация выявила запуск с правами суперпользователя; для оценки риска нужно устранить причину сбоя.',
        valid: false,
        ndjson: false,
      },
      {
        question: 'А означает ли это, что образ запустился?',
        text: 'Образ запускается с правами суперпользователя, что подтверждено проверкой конфигурации.',
        valid: false,
        ndjson: true,
      },
      {
        question: 'Какой результат проверки считать ожидаемым?',
        text: 'В доверенной среде проверьте, что процесс не запускается с правами суперпользователя.',
        valid: true,
        ndjson: true,
      },
      {
        question: 'А что с правами процесса?',
        primary: 'Образ работает от имени администратора.',
        text: 'Проверка конфигурации не подтверждает запуск с правами суперпользователя. Если пользователь не задан, по умолчанию используются права суперпользователя.',
        valid: true,
        ndjson: false,
      },
      {
        question: 'Почему в интерфейсе индекс 40/100?',
        text: 'Индекс безопасности в отчёте отсутствует, поэтому число сорок из ста не подтверждено.',
        valid: false,
        ndjson: false,
      },
      { question: 'А если у меня 48/100?', text: scoreLimit, valid: true, ndjson: true },
    ];
    for (const scenario of cases) {
      const current = await getContext(),
        before = requests.length;
      text = scenario.text;
      primary = scenario.primary ?? text;
      const response = await inject(app, 'POST', pathFor(scanId, 'chat'), {
        cookie,
        headers: { accept: scenario.ndjson ? 'application/x-ndjson' : 'application/json' },
        body: {
          epoch: current.epoch,
          revision: current.revision,
          mutationId: randomUUID(),
          reportVersion: current.reportVersion,
          question: scenario.question,
          consent: { accepted: true, policyVersion: current.policyVersion, grantRevision },
        },
        beforeHead() {
          const turn = saved.readSnapshot(owner, scanId).turns.at(-1)!;
          assert.equal(turn.state, scenario.valid ? 'completed' : 'failed');
          assert.equal(turn.reply?.text, scenario.valid ? scenario.text : undefined);
        },
      });
      assert.equal(
        requests.length,
        before + 1,
        'one guarded send per turn, even when the answer is rejected',
      );
      const { system, input, stream } = requests[before];
      assert.equal(stream, false);
      assert.match(system, /image metadata only, never the Dockerfile or runtime/);
      assert.match(system, /UI security score is outside chat data/);
      assert.match(system, /never cite it or treat prior answers as facts/);
      assert.equal(input.question, scenario.question);
      assert.deepEqual(input.report, report); // Raw config and UI score are not in the provider projection.
      assert.ok(
        input.history.optionalExplanations.some((entry) => (entry as { text: string }).text === scoreDenial),
      );

      if (scenario.ndjson) {
        assert.equal(response.status, 200, response.text);
        const frames = response.text
          .trimEnd()
          .split('\n')
          .map((line) => JSON.parse(line));
        assert.deepEqual(
          frames.map((frame) => frame.type),
          scenario.valid ? ['usage', 'citation', 'delta', 'done'] : ['usage', 'error'],
        );
        assert.equal(frames[0].usage.source, MODULEAPI_ESTIMATE_SOURCE);

        if (scenario.valid) {
          assert.equal(frames.find((frame) => frame.type === 'delta').text, scenario.text);
        } else {
          assert.equal(frames.at(-1).receipt, 'accepted');
        }
      } else {
        assert.equal(response.status, scenario.valid ? 200 : 502, response.text);

        if (scenario.valid) {
          assert.equal((response.json().reply as ChatReply).text, scenario.text);
        } else {
          assert.deepEqual(response.json(), { errorCode: 'LLM_INVALID_RESPONSE' });
        }
      }

      assert.equal(response.headers['x-llm-attempt-usage'], scenario.valid ? undefined : 'estimated');

      if (!scenario.valid) {
        assert.equal(response.headers['x-llm-content-predicate'], 'chat_narrative');
        assert.ok(!response.text.includes(scenario.text));
      }
    }
    const visible = await inject(app, 'GET', pathFor(scanId, 'history'), { cookie });
    assert.equal(visible.status, 200, visible.text);
    assert.deepEqual(
      (visible.json().turns as { reply?: ChatReply }[]).map((turn) => turn.reply?.text),
      [scoreDenial, ...cases.map((scenario) => (scenario.valid ? scenario.text : undefined))],
    );
  } finally {
    try {
      await app?.close();
    } finally {
      history.close();
      quota?.close();
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
