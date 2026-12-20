import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { HistoryStore } from '../server/api/src/llm/history-store.ts';
import { QuotaLedger } from '../server/api/src/llm/quota-ledger.ts';
import { DAY, quotaPolicyFromEnvironment } from '../server/api/src/llm/quota-policy.ts';
import { createOpenAiPolicy } from '../server/api/src/llm/openai-policy.ts';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  OPENAI_COST_BASIS,
} from '../server/api/src/llm/openai-accounting.ts';
import { prepareOpenAiSummary } from '../server/api/src/llm/openai-prepared-request.ts';
import { observeOpenAiUsage } from '../server/api/src/llm/openai-usage.ts';
import { validateReply } from '../server/api/src/llm/response.ts';
import {
  openAiSettings,
  openAiPrompts,
  openAiReport,
} from '../server/api/src/llm/tests/openai-core.fixture.ts';
import { hashValue } from '../server/api/src/llm/history-contract.ts';
import {
  summaryReservationContent,
  decodeSummarySlot,
  padSummary,
} from '../server/api/src/llm/summary-reservation.ts';
import {
  SUMMARY_STORAGE,
  decodeSummaryRecord,
  summaryRecordHash,
} from '../server/api/src/llm/summary-record.ts';
import { STATE, PROJECT, backupExportOperation } from './public-image-stand.mjs';
import {
  PUBLIC_LLM_ENV,
  PUBLIC_LLM_EXPORT_PROGRAM,
  PUBLIC_LLM_CURRENT_BACKUP_PROGRAM,
  currentHistorySchema,
  currentLlmFingerprint,
  reservationLlmFingerprint,
  publicAuthSchema,
  PUBLIC_AUTH_A3_DDL,
} from './public-llm-stand.mjs';
import { currentLlmBridgeFixture } from './public-cve-bridge-llm-fixtures.mjs';
import {
  changeReviewedBridgeBatching,
  HISTORICAL_APPLIED_BRIDGE_SHA,
  changeCurrentNamespaceClosure,
  CURRENT_APPLIED_CLOSURE_SHA,
  HISTORICAL_APPLIED_CLOSURE_SHA,
} from './public-cve-reviewed-batching-fixture.mjs';

import {
  cveRefreshHistorySchema,
  createCveRefreshLlmPreservation,
  readCveRefreshStores,
  cveRefreshLlmHelperArguments,
  validateCveRefreshLlmHelper,
  PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM,
} from './public-cve-schema5-preservation.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const owner = 'a'.repeat(32),
  scanId = '00000000-0000-4000-8000-000000000001';
const policy = quotaPolicyFromEnvironment(PUBLIC_LLM_ENV);
assert.ok(policy);
function temporary(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'cve-schema5-offline-')));
  fs.chmodSync(root, 0o700);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  return root;
}

function edit(path, sql, ...values) {
  const db = new DB(path);
  try {
    if (values.length) {
      db.prepare(sql).run(...values);
    } else {
      db.exec(sql);
    }
  } finally {
    db.close();
  }
}

function inspect(path, query) {
  const db = new DB(path, { readonly: true, fileMustExist: true });
  try {
    return db.prepare(query).get();
  } finally {
    db.close();
  }
}

// Independent oracle: never call a production fingerprint or trust receipt hashes.
function dump(path) {
  const db = new DB(path, { readonly: true, fileMustExist: true });
  try {
    db.defaultSafeIntegers(true);
    const typed = (value) =>
      value === null
        ? ['null']
        : Buffer.isBuffer(value)
          ? ['blob', value.toString('hex')]
          : typeof value === 'bigint'
            ? ['integer', String(value)]
            : [typeof value, value];
    const schema = db
      .prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name,tbl_name,sql')
      .raw()
      .all();

    return {
      versions: [db.pragma('application_id', { simple: true }), db.pragma('user_version', { simple: true })],
      schema,
      tables: schema
        .filter((row) => row[0] === 'table')
        .map(([, name]) => [
          name,
          db
            .prepare('SELECT rowid,* FROM "' + name.replaceAll('"', '""') + '" ORDER BY rowid')
            .raw()
            .all()
            .map((row) => row.map(typed)),
        ]),
    };
  } finally {
    db.close();
  }
}

function runBackup({ sources, backup, program = PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM }) {
  const code = program
    .replaceAll('/auth/', sources + '/')
    .replaceAll('/data/', sources + '/')
    .replaceAll('/backup', backup)
    .replace("process.on('SIGTERM',()=>process.exit(0));", '')
    .replace('setTimeout(()=>process.exit(73),300000);', '');

  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: join(ROOT, 'server/api'),
    env: {
      PATH: '/Users/vsevolod/.nvm/versions/node/v23.11.0/bin:/usr/bin:/bin',
      NODE_OPTIONS: process.env.NODE_OPTIONS ?? '',
      FULL_UI_EVIDENCE_DIR: process.env.FULL_UI_EVIDENCE_DIR ?? '',
      TMPDIR: backup,
    },
    timeout: 15000,
    maxBuffer: 65536,
    encoding: 'utf8',
  });
}

function seedA3Auth(path) {
  edit(
    path,
    `CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,salt TEXT NOT NULL,password_hash BLOB NOT NULL);
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL,revoked_at INTEGER);
    CREATE INDEX sessions_user ON sessions(user_id,expires_at);
    CREATE TABLE auth_attempts(bucket TEXT PRIMARY KEY,count INTEGER NOT NULL,expires_at INTEGER NOT NULL);
    CREATE TABLE trusted_sessions(token_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,session_id TEXT NOT NULL UNIQUE,generation INTEGER NOT NULL CHECK(generation>0));
    CREATE TABLE browser_access(id INTEGER PRIMARY KEY CHECK(id=1),fingerprint TEXT NOT NULL,incarnation TEXT NOT NULL);
    ${PUBLIC_AUTH_A3_DDL}`,
  );
  for (const [id, byte, generation] of [
    [owner, 0x8f, 7],
    ['f'.repeat(32), 0x7f, 9],
  ]) {
    edit(path, 'INSERT INTO users VALUES(?,?,?,?)', id, id + '@example.invalid', id, Buffer.alloc(64, byte));
    edit(path, 'INSERT INTO user_auth_state VALUES(?,?)', id, generation);
    edit(path, 'INSERT INTO password_resets VALUES(?,?,?,?)', id.repeat(2), id, generation, 1700000000123);
  }
  for (const [token, id, revoked, generation] of [
    ['b'.repeat(64), owner, null, 7],
    ['c'.repeat(64), 'f'.repeat(32), 1700000000456, 9],
  ]) {
    edit(path, 'INSERT INTO sessions VALUES(?,?,?,?)', token, id, 1900000000000, revoked);
    edit(path, 'INSERT INTO trusted_sessions VALUES(?,?,?)', token, token.slice(0, 32), generation);
  }
  edit(path, 'INSERT INTO browser_access VALUES(1,?,?)', 'd'.repeat(64), 'e'.repeat(32));
  edit(
    path,
    "INSERT INTO auth_attempts VALUES('synthetic-login',3,1700000000789),('synthetic-reset',2,1900000000000)",
  );
  const db = new DB(path, { readonly: true, fileMustExist: true });
  try {
    assert.equal(publicAuthSchema(db), 3);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
  } finally {
    db.close();
  }
}

const paidNow = Date.UTC(2026, 10, 7, 12);
function paidContract() {
  const provider = createOpenAiPolicy(
    {
      ...openAiSettings,
      monetaryLimit: 'uncapped',
      requestBudgetMicros: null,
      inputPriceMicrosPerMillion: 1,
      outputPriceMicrosPerMillion: 999999000,
      outputTokens: 1000,
    },
    openAiPrompts,
  );
  const quota = quotaPolicyFromEnvironment({
    ...PUBLIC_LLM_ENV,
    LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
    LLM_QUOTA_USER_COST_USD: undefined,
    LLM_QUOTA_SCAN_COST_USD: undefined,
    LLM_QUOTA_OBSERVATION_COST_USD: undefined,
    LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
    LLM_QUOTA_LIFETIME_USER_COST_MICROS: '5000000',
  });
  assert.ok(provider);
  assert.ok(quota);
  const approval = createOpenAiAccountingPolicy(
    {
      enabled: true,
      revision: 'schema5-preservation-paid-offline',
      monetaryLimit: 'uncapped',
      providerPolicyVersion: provider.version,
      quotaPolicyVersion: quota.version,
      billing: 'text-tokens-only-no-additional-fees',
      costBasis: OPENAI_COST_BASIS,
    },
    provider,
    quota,
  );
  assert.ok(approval);
  const report = { ...openAiReport, scanId },
    request = prepareOpenAiSummary(report, provider);
  const context = createOpenAiQuotaContext(
    {
      subject: owner,
      scanId,
      reportVersion: report.reportVersion,
      policyVersion: provider.version,
      requestHash: request.hash,
    },
    request,
    provider,
    approval,
  );
  assert.equal(context.reserve.costMicros, 1000000);

  return { provider, quota, context };
}

function seedPaidUnknown(path) {
  const contract = paidContract(),
    q = new QuotaLedger(path, contract.quota, () => paidNow, false);
  let unknownId;
  try {
    unknownId = q.reserveOpenAi(contract.context);
    assert.equal(q.dispatchOpenAi(unknownId, contract.context), true);
    assert.equal(
      q.observeOpenAi(
        unknownId,
        contract.context,
        observeOpenAiUsage(undefined, contract.context.reserve, contract.provider),
      ),
      false,
    );
  } finally {
    q.close();
  }
  const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
  // Retained pre-lifetime rows mirror the existing lifetime-budget regression:
  // old windows/policies/scans still count; no provider or historical cleanup.
  for (const [state, cost, subject, days] of [
    ['settled', 1000000, owner, 30],
    ['settled', 500000, owner, 1],
    ['reserved', 200000, owner, 30],
    ['dispatched', 300000, owner, 30],
    ['fault', 600000, owner, 30],
    ['dispatched', 5000000, 'another-owner', 30],
  ]) {
    const window = Math.floor((paidNow - days * DAY) / DAY) * DAY;
    edit(
      path,
      'INSERT INTO quota_attempt VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)',
      crypto.randomUUID(),
      hash(subject),
      hash(JSON.stringify([subject, 'old-' + state])),
      'a'.repeat(64),
      'b'.repeat(64),
      'c'.repeat(64),
      JSON.stringify({
        revision: 'old-paid-policy-without-lifetime',
        paidAccounting: 'retained-offline',
        user: { costMicros: 1000000 },
      }),
      window,
      window + 1000,
      state,
      10,
      10,
      cost,
      10,
      10,
      cost,
    );
  }

  return { ...contract, unknownId };
}

function seedRetainedSummaries(path) {
  const provider = paidContract().provider;
  const summaryPolicy = {
    provider: 'OpenAI',
    policy: provider,
    version: provider.version,
    findings: provider.findings,
    requestBytes: provider.requestBytes,
    responseBytes: provider.responseBytes,
  };
  const store = new HistoryStore(path, false),
    expected = [];
  try {
    for (const [suffix, kind] of [
      ['4', 'ordinary'],
      ['5', 'padded-ordinary'],
      ['6', 'live-previous'],
      ['7', 'expired-previous'],
    ]) {
      const report = { ...openAiReport, scanId: '00000000-0000-4000-8000-00000000000' + suffix };
      const value = validateReply(
        {
          scanId: report.scanId,
          digest: report.digest,
          platform: report.platform,
          reportVersion: report.reportVersion,
          hypotheses: [
            {
              text: 'Находка требует проверки оператором; эксплуатация не подтверждена.',
              citations: [report.findings[0].findingId],
            },
          ],
        },
        report,
        true,
      );
      store.writeSummary(owner, report, summaryPolicy, value);
      const scope = hashValue([owner, report.scanId]);
      const plain = inspect(path, `SELECT content FROM llm_summary WHERE scope='${scope}'`).content;
      const padded = padSummary(plain);

      if (kind === 'padded-ordinary' || kind === 'live-previous') {
        edit(
          path,
          'UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?',
          padded,
          summaryRecordHash(scope, padded),
          scope,
        );
      }

      let id = null,
        deadline = null,
        content = kind === 'padded-ordinary' ? padded : plain;

      if (kind.endsWith('previous')) {
        deadline = Date.now() + 120000;
        id = store.reserveSummary(owner, report.scanId, deadline);

        if (kind === 'expired-previous') {
          deadline = 1;
        }

        content = summaryReservationContent(id, report.scanId, deadline, plain);

        if (kind === 'expired-previous') {
          edit(
            path,
            'UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?',
            content,
            summaryRecordHash(scope, content),
            scope,
          );
        }
      }

      expected.push({
        kind,
        scope,
        content,
        content_hash: summaryRecordHash(scope, content),
        previous: plain,
        id,
        deadline,
      });
    }
    store.assertHealthy();
  } finally {
    store.close();
  }

  return expected;
}

function assertRichWitness(paths, rich, version) {
  const auth = new DB(paths.auth, { readonly: true, fileMustExist: true });
  try {
    assert.equal(publicAuthSchema(auth), 3);
    for (const [table, count] of [
      ['users', 2],
      ['sessions', 2],
      ['trusted_sessions', 2],
      ['auth_attempts', 2],
      ['browser_access', 1],
      ['user_auth_state', 2],
      ['password_resets', 2],
    ]) {
      assert.equal(auth.prepare(`SELECT count(*) n FROM ${table}`).get().n, count);
    }
    assert.deepEqual(auth.prepare('SELECT * FROM users WHERE id=?').get(owner), {
      id: owner,
      email: owner + '@example.invalid',
      salt: owner,
      password_hash: Buffer.alloc(64, 0x8f),
    });
    assert.deepEqual(auth.prepare('SELECT * FROM password_resets WHERE user_id=?').get(owner), {
      token_hash: owner.repeat(2),
      user_id: owner,
      generation: 7,
      expires_at: 1700000000123,
    });
    assert.deepEqual(auth.prepare('SELECT * FROM user_auth_state ORDER BY user_id').all(), [
      { user_id: owner, generation: 7 },
      { user_id: 'f'.repeat(32), generation: 9 },
    ]);
    assert.deepEqual(auth.prepare('SELECT revoked_at FROM sessions ORDER BY token_hash').pluck().all(), [
      null,
      1700000000456,
    ]);
    assert.deepEqual(
      auth.prepare('SELECT generation FROM trusted_sessions ORDER BY token_hash').pluck().all(),
      [7, 9],
    );
    assert.deepEqual(auth.prepare('SELECT * FROM browser_access').get(), {
      id: 1,
      fingerprint: 'd'.repeat(64),
      incarnation: 'e'.repeat(32),
    });
    assert.deepEqual(auth.pragma('foreign_key_check'), []);
  } finally {
    auth.close();
  }
  for (const expected of rich.summaries) {
    const row = inspect(
      paths.history,
      `SELECT scope,content,content_hash FROM llm_summary WHERE scope='${expected.scope}'`,
    );

    if (version === 4 && expected.kind.endsWith('previous')) {
      assert.equal(row, undefined);
      continue;
    }

    assert.deepEqual(row, {
      scope: expected.scope,
      content: expected.content,
      content_hash: expected.content_hash,
    });
    const slot = decodeSummarySlot(row);
    assert.equal(slot.scanId, JSON.parse(expected.previous).value.scanId);

    if (expected.kind.endsWith('previous')) {
      assert.deepEqual(slot.reservation, {
        version: 'durable-summary-reservation-v1',
        id: expected.id,
        scanId: slot.scanId,
        deadline: expected.deadline,
        previous: expected.previous,
      });
      assert.equal(slot.reservation.previous.trimEnd(), expected.previous);
      assert.ok(Buffer.byteLength(slot.reservation.previous) < SUMMARY_STORAGE.entryBytes);
    } else {
      assert.equal(slot.reservation, undefined);
    }

    assert.deepEqual(
      slot.record,
      decodeSummaryRecord({
        scope: expected.scope,
        content: expected.previous,
        content_hash: summaryRecordHash(expected.scope, expected.previous),
      }),
    );

    if (expected.kind !== 'ordinary') {
      assert.equal(Buffer.byteLength(row.content), 69632);
    }

    if (expected.kind === 'padded-ordinary') {
      assert.ok(row.content.endsWith(' '.repeat(100)));
    }
  }
  const quota = new QuotaLedger(paths.quota, rich.paid.quota, () => paidNow, false);
  try {
    const view = quota.snapshot(owner, scanId);
    assert.deepEqual(view.lifetimeBudget, {
      limitMicros: 5000000,
      usedMicros: 1500000,
      heldMicros: 2100000,
      remainingMicros: 1400000,
    });
    assert.equal(view.user.held.costMicros, 1000000);
    assert.equal(view.user.carried.costMicros, 1100000);
    assert.equal(view.user.used.costMicros, 0);
    assert.equal(view.reason, 'policy_fault');
    assert.deepEqual(quota.snapshot('another-owner', scanId).lifetimeBudget, {
      limitMicros: 5000000,
      usedMicros: 0,
      heldMicros: 5000000,
      remainingMicros: 0,
    });
  } finally {
    quota.close();
  }
  const unknown = inspect(paths.quota, `SELECT * FROM quota_attempt WHERE id='${rich.paid.unknownId}'`);
  const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
  assert.deepEqual(unknown, {
    id: rich.paid.unknownId,
    user_key: hash(owner),
    scan_key: hash(JSON.stringify([owner, scanId])),
    report_hash: rich.paid.context.binding.reportVersion,
    policy_hash: rich.paid.context.binding.policyVersion,
    request_hash: rich.paid.context.binding.requestHash,
    quota_policy: JSON.stringify({ ...rich.paid.quota, paidAccounting: rich.paid.context.accounting }),
    window: Math.floor(paidNow / DAY) * DAY,
    expires: paidNow + rich.paid.quota.receiptMs,
    state: 'dispatched',
    reserve_input: rich.paid.context.reserve.input,
    reserve_output: rich.paid.context.reserve.output,
    reserve_cost: 1000000,
    input: rich.paid.context.reserve.input,
    output: rich.paid.context.reserve.output,
    cost: 1000000,
    receipt: null,
  });
  assert.equal(inspect(paths.quota, 'SELECT clock FROM quota_meta WHERE id=1').clock, paidNow);
  const later = new QuotaLedger(paths.quota, rich.paid.quota, () => paidNow + 40 * DAY, false);
  try {
    const view = later.snapshot(owner, scanId);
    assert.deepEqual(view.lifetimeBudget, {
      limitMicros: 5000000,
      usedMicros: 1500000,
      heldMicros: 2100000,
      remainingMicros: 1400000,
    });
    assert.equal(view.user.held.costMicros, 0);
    assert.equal(view.user.carried.costMicros, 2100000);
  } finally {
    later.close();
  }
}

function fixture(t, { version = 5, missingLlm = false, populated = false } = {}) {
  const root = temporary(t),
    sources = join(root, 'sources');
  fs.mkdirSync(sources, { mode: 0o700 });
  for (const name of ['.gitignore', '.dockerignore']) {
    fs.writeFileSync(join(root, name), STATE + '/\n');
  }
  const state = join(root, STATE),
    parent = join(state, 'llm-deployments'),
    audit = join(parent, 'deploy-' + 'b'.repeat(32));
  fs.mkdirSync(audit, { recursive: true, mode: 0o700 });
  fs.chmodSync(state, 0o700);
  fs.chmodSync(parent, 0o700);
  const lock = {
    path: join(state, '.operation.lock'),
    verify() {
      assert.ok(fs.lstatSync(this.path).isDirectory());
    },
  };
  fs.mkdirSync(lock.path, { mode: 0o700 });
  const paths = {
    auth: join(sources, 'auth.sqlite'),
    ledger: join(sources, 'ledger.sqlite'),
    history: join(sources, 'llm-history.sqlite'),
    quota: join(sources, 'llm-usage.sqlite'),
  };

  if (populated) {
    seedA3Auth(paths.auth);
  } else {
    edit(
      paths.auth,
      "CREATE TABLE users(id TEXT,credential TEXT);INSERT INTO users VALUES('synthetic','never-private');CREATE TABLE sessions(id TEXT);CREATE TABLE trusted_sessions(id TEXT);CREATE TABLE browser_access(id TEXT);CREATE TABLE auth_attempts(id TEXT);",
    );
  }

  edit(
    paths.ledger,
    "CREATE TABLE scans(state TEXT);CREATE TABLE outbox(delivered_at TEXT,lease_token TEXT);CREATE TABLE reports(id INTEGER,body BLOB);INSERT INTO reports VALUES(9007199254740993,X'00ff80');PRAGMA user_version=15;",
  );
  const history = new HistoryStore(paths.history, true);
  try {
    history.reserveSummary(owner, scanId, Date.now() + 120000);
  } finally {
    history.close();
  }
  const scope = hashValue([owner, scanId]),
    head = { epoch: crypto.randomUUID(), revision: 7, turns: [], decisions: [], pending: null };
  edit(
    paths.history,
    'INSERT INTO history_head VALUES(?,?,?,?,?)',
    scope,
    head.epoch,
    head.revision,
    JSON.stringify(head),
    hashValue(head),
  );
  const expired = summaryReservationContent('00000000-0000-4000-8000-000000000002', scanId, 1, null);
  edit(
    paths.history,
    'INSERT INTO llm_summary VALUES(?,?,?)',
    'c'.repeat(64),
    expired,
    summaryRecordHash('c'.repeat(64), expired),
  );
  const q = new QuotaLedger(paths.quota, policy, () => 1700000000000, true);
  try {
    // Separate free and paid witnesses. A real owner policy fault correctly
    // prevents a later reserve; seedPaidUnknown creates paid UNKNOWN first and
    // only then introduces historical faults, without bypassing that admission.
    if (!populated) {
      for (let i = 0; i < 3; i++) {
        const id = q.reserve(
          {
            subject: owner,
            scanId,
            reportVersion: 'a'.repeat(64),
            policyVersion: 'b'.repeat(64),
            requestHash: String(i).repeat(64),
          },
          { input: 100, output: 30, costMicros: 0 },
        );

        if (i > 0) {
          assert.equal(q.dispatch(id), true);
        }

        if (i === 2) {
          assert.equal(q.observe(id, { normal: false, input: 1 }), false);
        }
      }
    }
  } finally {
    q.close();
  }
  for (const path of Object.values(paths)) {
    edit(
      path,
      "CREATE TABLE opaque(value);INSERT INTO opaque(rowid,value) VALUES(17,9007199254740993),(18,'9007199254740993'),(19,X'00ff80'),(20,NULL),(21,1.5);",
    );
    fs.chmodSync(path, 0o600);
  }
  const rich = populated
    ? { summaries: seedRetainedSummaries(paths.history), paid: seedPaidUnknown(paths.quota) }
    : null;
  const healthy = new HistoryStore(paths.history, false);
  try {
    healthy.assertHealthy();
  } finally {
    healthy.close();
  }

  if (version !== 5) {
    edit(
      paths.history,
      (populated && version === 4
        ? "DELETE FROM llm_summary WHERE json_extract(content,'$.version')='durable-summary-reservation-v1';"
        : 'DELETE FROM llm_summary;') +
        'PRAGMA user_version=' +
        version,
    );

    if (version === 3) {
      edit(paths.history, 'DROP TABLE llm_summary');
    }
  }

  let captures = 0,
    stateChecks = 0;
  const helper = async (phase, purpose, work) => {
    assert.equal(purpose, 'backup');
    captures++;
    const backup = join(root, 'native-' + phase);
    fs.mkdirSync(backup, { mode: 0o700 });
    const result = runBackup({ sources, backup });
    assert.equal(result.status, 0, result.stderr);
    const receipt = JSON.parse(fs.readFileSync(join(backup, 'ready.json')));

    if (missingLlm) {
      receipt.llmPresent = false;
    }

    const dispatch = async (args) => {
      assert.deepEqual(args.slice(0, 6), [
        'container',
        'exec',
        'synthetic-helper',
        'node',
        '-e',
        PUBLIC_LLM_EXPORT_PROGRAM,
      ]);
      const { group, request } = JSON.parse(args.at(-1));

      // The offline native process owns host-uid files; only container transport
      // stamps project uid65532, as in the existing reviewed bridge fixture.
      if (request.action === 'chunk') {
        request.stamp.uid = String(process.getuid());
      }

      const value = backupExportOperation(fs, crypto, request, {
        backup: join(backup, group),
        auth: paths[group === 'core' ? 'auth' : 'history'],
        ledger: paths[group === 'core' ? 'ledger' : 'quota'],
      });

      if (request.action === 'manifest') {
        for (const role of ['auth', 'ledger']) {
          value.files[role].uid = '65532';
          value.sources[role].forEach((part) => {
            part.stamp.uid = '65532';
          });
        }
      }

      return JSON.stringify(value);
    };

    return work(
      'synthetic-helper',
      dispatch,
      async () => {
        lock.verify();
      },
      receipt,
    );
  };
  const options = {
    DB,
    root,
    lock,
    audit,
    helper,
    verifyState: async () => {
      stateChecks++;
      lock.verify();
    },
  };

  return {
    options,
    paths,
    sources,
    root,
    audit,
    rich,
    captures: () => captures,
    stateChecks: () => stateChecks,
    dump: () => Object.fromEntries(Object.entries(paths).map(([kind, path]) => [kind, dump(path)])),
  };
}

for (const version of [3, 4, 5]) {
  test(`native backup and fresh three-phase preservation keep all four stores at schema${version}`, async (t) => {
    const f = fixture(t, { version }),
      before = f.dump(),
      bytes = Object.values(f.paths).map((path) => fs.readFileSync(path));

    if (version === 5) {
      const db = new DB(f.paths.history);
      try {
        assert.throws(() => currentHistorySchema(db));
      } finally {
        db.close();
      }
      const rejected = join(f.root, 'old-native');
      fs.mkdirSync(rejected, { mode: 0o700 });
      assert.equal(
        runBackup({ sources: f.sources, backup: rejected, program: PUBLIC_LLM_CURRENT_BACKUP_PROGRAM })
          .status,
        70,
      );
      assert.throws(() => currentLlmFingerprint(DB, fs, crypto, f.paths.history, 'history'));
    }

    const take = createCveRefreshLlmPreservation(f.options),
      baseline = await take('fenced');
    assert.equal(baseline.historyVersion, version);
    assert.equal(baseline.empty, false);
    assert.deepEqual(await readCveRefreshStores({ DB, directory: join(f.audit, 'fenced') }), baseline);
    assert.deepEqual(await take('before-api'), baseline);
    assert.deepEqual(await take('after-api'), baseline);
    assert.equal(f.captures(), 3);
    assert.equal(f.stateChecks(), 6);
    assert.deepEqual(f.dump(), before);
    assert.deepEqual(
      Object.values(f.paths).map((path) => fs.readFileSync(path)),
      bytes,
    );
    const sourceHistory = dump(f.paths.history),
      sourceQuota = dump(f.paths.quota);
    assert.deepEqual(dump(join(f.audit, 'after-api/llm/auth.sqlite')), sourceHistory);
    assert.deepEqual(dump(join(f.audit, 'after-api/llm/ledger.sqlite')), sourceQuota);

    if (version === 5) {
      const rows = inspect(
        f.paths.history,
        'SELECT count(*) n,min(length(CAST(content AS BLOB))) bytes FROM llm_summary',
      );
      assert.deepEqual(rows, { n: 2, bytes: 69632 });
      assert.deepEqual(
        inspect(
          f.paths.quota,
          "SELECT count(*) n,sum(input) held_input,sum(output) held_output FROM quota_attempt WHERE state IN ('reserved','dispatched','fault')",
        ),
        { n: 3, held_input: 300, held_output: 90 },
      );
      const reopened = new HistoryStore(f.paths.history, false);
      try {
        reopened.assertHealthy();
      } finally {
        reopened.close();
      }
      const quota = new QuotaLedger(f.paths.quota, policy, () => 1700000000000, false);
      try {
        assert.equal(quota.snapshot(owner, scanId).user.held.input, 300);
      } finally {
        quota.close();
      }
    }
  });
}
for (const version of [4, 5]) {
  test(`populated A3/nonzero paid UNKNOWN/lifetime/summary bytes survive every schema${version} fence and reopen`, async (t) => {
    const f = fixture(t, { version, populated: true });
    assertRichWitness(f.paths, f.rich, version);
    assert.equal(inspect(f.paths.history, 'SELECT count(*) n FROM llm_summary').n, version === 5 ? 6 : 2);
    const before = f.dump(),
      bytes = Object.values(f.paths).map((path) => fs.readFileSync(path));
    const take = createCveRefreshLlmPreservation(f.options);
    let baseline;
    for (const phase of ['fenced', 'before-api', 'after-api']) {
      const observed = await take(phase);

      if (phase === 'fenced') {
        baseline = observed;
      } else {
        assert.deepEqual(observed, baseline);
      }

      for (const [kind, relative] of [
        ['auth', 'core/auth.sqlite'],
        ['ledger', 'core/ledger.sqlite'],
        ['history', 'llm/auth.sqlite'],
        ['quota', 'llm/ledger.sqlite'],
      ]) {
        assert.deepEqual(dump(join(f.audit, phase, relative)), before[kind]);
      }
      assertRichWitness(f.paths, f.rich, version);
    }
    assert.equal(baseline.historyVersion, version);
    assert.equal(f.captures(), 3);
    assert.deepEqual(f.dump(), before);
    assert.deepEqual(
      Object.values(f.paths).map((path) => fs.readFileSync(path)),
      bytes,
    );
    const reopened = new HistoryStore(f.paths.history, false);
    try {
      reopened.assertHealthy();
    } finally {
      reopened.close();
    }
  });
}
for (const field of [
  'A3 generation',
  'reset expiry',
  'session revocation',
  'paid reserve cost',
  'UNKNOWN receipt',
  'retained previous',
  'allocation padding',
]) {
  test('populated fresh equality rejects recomputed real-row drift: ' + field, async (t) => {
    const f = fixture(t, { populated: true }),
      take = createCveRefreshLlmPreservation(f.options);
    await take('fenced');

    if (field === 'A3 generation') {
      edit(f.paths.auth, 'UPDATE user_auth_state SET generation=generation+1');
    }

    if (field === 'reset expiry') {
      edit(f.paths.auth, 'UPDATE password_resets SET expires_at=expires_at+1');
    }

    if (field === 'session revocation') {
      edit(f.paths.auth, 'UPDATE sessions SET revoked_at=1700000000999 WHERE revoked_at IS NULL');
    }

    if (field === 'paid reserve cost') {
      edit(
        f.paths.quota,
        'UPDATE quota_attempt SET reserve_cost=reserve_cost+1 WHERE id=?',
        f.rich.paid.unknownId,
      );
    }

    if (field === 'UNKNOWN receipt') {
      edit(
        f.paths.quota,
        'UPDATE quota_attempt SET receipt=? WHERE id=?',
        'd'.repeat(64),
        f.rich.paid.unknownId,
      );
    }

    if (field === 'retained previous' || field === 'allocation padding') {
      const expected = f.rich.summaries.find((row) => row.kind === 'expired-previous');
      let content;

      if (field === 'retained previous') {
        const value = JSON.parse(expected.content);
        value.previous = value.previous.replace('Находка', 'Сведения');
        content = padSummary(JSON.stringify(value));
      } else {
        content = expected.content.slice(0, -1) + '\t';
      }

      assert.equal(Buffer.byteLength(content), 69632);
      assert.notEqual(content, expected.content);
      const row = {
        scope: expected.scope,
        content,
        content_hash: summaryRecordHash(expected.scope, content),
      };
      assert.ok(
        decodeSummarySlot(row).reservation,
        'mutation remains a valid held envelope with a recomputed hash',
      );
      edit(
        f.paths.history,
        'UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?',
        row.content,
        row.content_hash,
        row.scope,
      );
    }

    await assert.rejects(take('before-api'), /refused\/HOLD/);
  });
}
for (const phase of ['before-api', 'after-api']) {
  for (const [kind, sql] of [
    ['auth', "UPDATE users SET credential='changed'"],
    ['ledger', "UPDATE reports SET body=X'00ff81'"],
    ['history', 'UPDATE history_head SET revision=8'],
    ['history', "UPDATE history_meta SET incarnation='00000000-0000-4000-8000-000000000099'"],
    ['history', "UPDATE llm_summary SET content=replace(content,'120','121')"],
    ['history', "UPDATE llm_summary SET content_hash='" + 'd'.repeat(64) + "'"],
    ['quota', 'UPDATE quota_attempt SET reserve_input=reserve_input+1'],
    ['quota', "UPDATE quota_attempt SET state='released' WHERE state='fault'"],
    ['quota', 'UPDATE quota_meta SET clock=clock+1'],
  ]) {
    test(`fresh ${phase} equality rejects ${kind}: ${sql.split(' ').slice(0, 3).join(' ')}`, async (t) => {
      const f = fixture(t),
        take = createCveRefreshLlmPreservation(f.options);
      await take('fenced');

      if (phase === 'after-api') {
        await take('before-api');
      }

      // Always change actual bytes, never just the claimed receipt. A content-only
      // edit is deliberately unconditional even when a timestamp has no '120'.
      if (sql.includes("replace(content,'120','121')")) {
        edit(f.paths.history, "UPDATE llm_summary SET content=substr(content,1,length(content)-1)||'x'");
      } else {
        edit(f.paths[kind], sql);
      }

      await assert.rejects(take(phase), /refused\/HOLD/);
      assert.ok(!fs.existsSync(join(f.audit, 'complete.json')));
      await assert.rejects(take(phase), /refused\/HOLD/);
    });
  }
}
for (const [name, sql] of [
  ['rowid', 'UPDATE opaque SET rowid=23 WHERE rowid=17'],
  ['BLOB', "UPDATE opaque SET value=X'00ff81' WHERE rowid=19"],
  ['integer versus text', "UPDATE opaque SET value='9007199254740993' WHERE rowid=17"],
  ['extra schema', 'CREATE TABLE unexpected(v)'],
]) {
  test('full typed fingerprint rejects ' + name + ' in every store', async (t) => {
    const f = fixture(t);
    const before = {};
    for (const kind of Object.keys(f.paths)) {
      before[kind] = reservationLlmFingerprint(DB, fs, crypto, f.paths[kind], kind);
    }
    for (const kind of Object.keys(f.paths)) {
      edit(f.paths[kind], sql);
      assert.notEqual(reservationLlmFingerprint(DB, fs, crypto, f.paths[kind], kind), before[kind]);
    }
  });
}
for (const fault of [
  'pending chat',
  'queued scan',
  'undelivered outbox',
  'unknown schema',
  'missing summary DDL',
  'wrong application',
]) {
  test('native capture refuses ' + fault, async (t) => {
    const f = fixture(t);

    if (fault === 'pending chat') {
      edit(f.paths.history, "UPDATE history_head SET content=json_set(content,'$.pending',json('{}'))");
    }

    if (fault === 'queued scan') {
      edit(f.paths.ledger, "INSERT INTO scans VALUES('queued')");
    }

    if (fault === 'undelivered outbox') {
      edit(f.paths.ledger, 'INSERT INTO outbox VALUES(NULL,NULL)');
    }

    if (fault === 'unknown schema') {
      edit(f.paths.history, 'PRAGMA user_version=6');
    }

    if (fault === 'missing summary DDL') {
      edit(f.paths.history, 'DROP TABLE llm_summary');
    }

    if (fault === 'wrong application') {
      edit(f.paths.history, 'PRAGMA application_id=1');
    }

    await assert.rejects(createCveRefreshLlmPreservation(f.options)('fenced'));
    assert.ok(!fs.existsSync(join(f.audit, 'before-api')));
  });
}
test('fresh capture is not reused from a historical audit; order, concurrency, missing LLM and migration flags refuse', async (t) => {
  const f = fixture(t),
    take = createCveRefreshLlmPreservation(f.options);
  await assert.rejects(take('after-api'));
  assert.equal(f.captures(), 0);
  const first = take('fenced');
  await assert.rejects(take('fenced'));
  await first;
  assert.equal(f.captures(), 1);
  assert.throws(() => createCveRefreshLlmPreservation({ ...f.options, migrateSummary: true }));
  const missing = fixture(t, { missingLlm: true });
  await assert.rejects(createCveRefreshLlmPreservation(missing.options)('fenced'));
});
for (const fault of ['modified prior snapshot', 'sidecar', 'symlink', 'hardlink', 'replaced directory']) {
  test('sealed evidence rejects ' + fault, async (t) => {
    const f = fixture(t),
      take = createCveRefreshLlmPreservation(f.options);
    await take('fenced');
    const path = join(f.audit, 'fenced/llm/auth.sqlite');

    if (fault === 'modified prior snapshot') {
      edit(path, 'UPDATE history_head SET revision=9');
    }

    if (fault === 'sidecar') {
      fs.writeFileSync(path + '-wal', 'not-a-real-wal', { mode: 0o600 });
    }

    if (fault === 'symlink') {
      fs.renameSync(path, path + '.retained');
      fs.symlinkSync(path + '.retained', path);
    }

    if (fault === 'hardlink') {
      fs.linkSync(path, path + '.link');
    }

    if (fault === 'replaced directory') {
      const dir = dirname(path);
      fs.renameSync(dir, dir + '.retained');
      fs.symlinkSync(dir + '.retained', dir);
    }

    await assert.rejects(take('before-api'));
    assert.equal(f.captures(), 1);
  });
}

test('helper arguments retain RO/nocopy/network-none backup and reject all migration purposes', () => {
  const args = cveRefreshLlmHelperArguments(
    `${PROJECT}-llm-${'a'.repeat(32)}-fenced`,
    'sha256:' + 'a'.repeat(64),
  );
  assert.equal(args.at(-1), PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM);
  assert.ok(args.includes('none'));
  for (const mount of args.filter((value) => value.startsWith('type=volume,'))) {
    assert.ok(mount.includes(',readonly,volume-nocopy'));
  }
  for (const purpose of ['initialize', 'check', 'migrate-summary', 'migrate-history-v4-to-v5']) {
    assert.throws(() =>
      cveRefreshLlmHelperArguments(
        `${PROJECT}-llm-${'a'.repeat(32)}-fenced`,
        'sha256:' + 'a'.repeat(64),
        purpose,
      ),
    );
  }
  assert.ok(!PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM.includes('migrateSummaryReservations'));
});
const exactSummaryDDL =
  'CREATE TABLE llm_summary(\n  scope TEXT PRIMARY KEY CHECK(length(scope)=64),\n  content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=69632),\n  content_hash TEXT NOT NULL CHECK(length(content_hash)=64)) STRICT';
for (const scenario of [
  { name: 'accept3', version: 3, table: false, accept: true },
  { name: 'accept4', version: 4, table: true, accept: true },
  { name: 'accept5', version: 5, table: true, accept: true },
  { name: 'unknown6', version: 6, table: true },
  { name: 'wrong application', version: 5, table: true, application: 1 },
  { name: 'weakened size DDL', version: 5, table: true, ddl: exactSummaryDDL.replace('<=69632', '<=69633') },
  { name: 'non-STRICT', version: 5, table: true, ddl: exactSummaryDDL.replace(' STRICT', '') },
  { name: 'extra summary index', version: 5, table: true, index: true },
  { name: 'schema3 with summary', version: 3, table: true },
  { name: 'schema4 without summary', version: 4, table: false },
  { name: '65 entries', version: 5, table: true, rows: 65, bytes: 2 },
  { name: 'over 2MiB total', version: 5, table: true, rows: 31, bytes: 69632 },
]) {
  test('maintained strict schema classifier: ' + scenario.name, () => {
    const db = new DB(':memory:');
    try {
      db.pragma('application_id=' + (scenario.application ?? 1145655602));
      db.pragma('user_version=' + scenario.version);

      if (scenario.table) {
        db.exec(scenario.ddl ?? exactSummaryDDL);
      }

      if (scenario.index) {
        db.exec('CREATE INDEX extra_summary_index ON llm_summary(content_hash)');
      }

      if (scenario.rows) {
        const insert = db.prepare('INSERT INTO llm_summary VALUES(?,?,?)');
        for (let i = 0; i < scenario.rows; i++) {
          insert.run(i.toString(16).padStart(64, '0'), 'x'.repeat(scenario.bytes), 'a'.repeat(64));
        }
      }

      if (scenario.accept) {
        assert.equal(cveRefreshHistorySchema(db), scenario.version);
      } else {
        assert.throws(() => cveRefreshHistorySchema(db));
      }
    } finally {
      db.close();
    }
  });
}
function replaceOne(source, from, to) {
  assert.equal(source.split(from).length, 2);

  return source.replace(from, to);
}

const sourceHash = (source) => crypto.createHash('sha256').update(source).digest('hex');
const reviewed = Object.freeze({
  bridge: {
    PREPARED: '2abc9fa4720e70204c39a8af3f49687b469ee571efc72a55413eb1fcd3b8690d',
    APPLIED: '1e95cc5ce7e97119b259a370d820effafdc06ddcb163798f06f9afdccc489f0c',
  },
  closure: {
    PREPARED: 'e0d887e329db52cf75e01af30f72be4152f7acbc5e89993c065aee8a481654db',
    APPLIED: CURRENT_APPLIED_CLOSURE_SHA,
  },
});
const bridgeAnchor =
  "import { createPublicPreservationCapture } from './public-refresh-cve-preservation.mjs';";
const bridgeImport =
  "\nimport { createCveRefreshLlmPreservation, cveRefreshLlmHelperArguments, validateCveRefreshLlmHelper } from './public-cve-schema5-preservation.mjs';";
const bridgeCaptureAnchor = '        const llm = runtime.selection ? runtime.llm : null;';
const bridgeLazyImport =
  "\n        const { createCveRefreshLlmPreservation, cveRefreshLlmHelperArguments, validateCveRefreshLlmHelper } = llm\n          ? await import('./public-cve-schema5-preservation.mjs') : {};";
const bridgeCalls = [
  ['llm.validateCurrentPublicLlmHelper(', 'validateCveRefreshLlmHelper('],
  ['llm.currentPublicLlmHelperArguments(', 'cveRefreshLlmHelperArguments('],
  ['llm.createCurrentPublicLlmPreservation(', 'createCveRefreshLlmPreservation('],
];
const closureAnchor = "'scripts/public-cve-bridge-runtime.mjs', 'scripts/public-cve-bridge.mjs',";
const closureAddition = " 'scripts/public-cve-schema5-preservation.mjs',";
function sourceMode(source, kind) {
  const matches = Object.entries(reviewed[kind]).filter(([, hash]) => hash === sourceHash(source));
  assert.equal(
    matches.length,
    1,
    `Unreviewed or partial ${kind} source; exact PREPARED/APPLIED bytes required`,
  );

  return matches[0][0];
}

function changeBridgeWiring(source, forward) {
  if (!forward) {
    source = changeReviewedBridgeBatching(source, false);
  }

  source = forward
    ? replaceOne(source, bridgeCaptureAnchor, bridgeCaptureAnchor + bridgeLazyImport)
    : replaceOne(source, bridgeCaptureAnchor + bridgeLazyImport, bridgeCaptureAnchor);
  for (const [before, after] of bridgeCalls) {
    source = replaceOne(source, forward ? before : after, forward ? after : before);
  }

  if (forward) {
    assert.equal(sourceHash(source), HISTORICAL_APPLIED_BRIDGE_SHA);
    source = changeReviewedBridgeBatching(source, true);
  }

  return source;
}

function sourceVariants(source, kind) {
  const mode = sourceMode(source, kind);
  const change = (text, forward) => {
    if (kind === 'bridge') {
      return changeBridgeWiring(text, forward);
    }

    if (!forward) {
      text = changeCurrentNamespaceClosure(text, false);
    }

    text = replaceOne(
      text,
      forward ? closureAnchor : closureAnchor + closureAddition,
      forward ? closureAnchor + closureAddition : closureAnchor,
    );

    return forward ? changeCurrentNamespaceClosure(text, true) : text;
  };
  const variants =
    mode === 'PREPARED'
      ? { PREPARED: source, APPLIED: change(source, true) }
      : { PREPARED: change(source, false), APPLIED: source };
  for (const mode of ['PREPARED', 'APPLIED']) {
    assert.equal(sourceMode(variants[mode], kind), mode);
  }

  return variants;
}

function sourcePlan() {
  return {
    bridge: sourceVariants(fs.readFileSync(join(ROOT, 'scripts/public-cve-bridge.mjs'), 'utf8'), 'bridge'),
    closure: sourceVariants(
      fs.readFileSync(join(ROOT, 'scripts/public-llm-source-build.mjs'), 'utf8'),
      'closure',
    ),
  };
}

function bridgeSource({ mode, source }) {
  assert.ok(['PREPARED', 'APPLIED'].includes(mode));
  assert.equal(sourceMode(source, 'bridge'), mode);
  // APPLIED is an identity path: never try replacing vanished OLD call sites.
  const wired = mode === 'APPLIED' ? source : changeBridgeWiring(source, true);
  assert.equal(sourceMode(wired, 'bridge'), 'APPLIED');

  return wired;
}

for (const mode of ['PREPARED', 'APPLIED']) {
  test(`${mode} bridge harness accepts exact wiring idempotently without old-call replacement in APPLIED`, () => {
    const plan = sourcePlan(),
      wired = bridgeSource({ mode, source: plan.bridge[mode] });
    assert.equal(wired, plan.bridge.APPLIED);
    assert.equal(bridgeSource({ mode: 'APPLIED', source: wired }), wired);
    assert.equal(sourceVariants(plan.bridge.APPLIED, 'bridge').PREPARED, plan.bridge.PREPARED);
    assert.equal(
      sourceHash(changeReviewedBridgeBatching(plan.bridge.APPLIED, false)),
      HISTORICAL_APPLIED_BRIDGE_SHA,
    );
    assert.equal(sourceVariants(plan.closure.APPLIED, 'closure').PREPARED, plan.closure.PREPARED);
    assert.equal(
      sourceHash(changeCurrentNamespaceClosure(plan.closure.APPLIED, false)),
      HISTORICAL_APPLIED_CLOSURE_SHA,
    );
  });
}
for (const fault of ['partial call', 'import only', 'duplicate import', 'wrong helper', 'foreign bytes']) {
  test('bridge source mode fails closed on ' + fault, () => {
    const plan = sourcePlan();
    let source;

    if (fault === 'partial call') {
      source = plan.bridge.PREPARED.replace(bridgeCalls[0][0], bridgeCalls[0][1]);
    }

    if (fault === 'import only') {
      source = plan.bridge.PREPARED.replace(bridgeAnchor, bridgeAnchor + bridgeImport);
    }

    if (fault === 'duplicate import') {
      source = plan.bridge.APPLIED.replace(bridgeLazyImport, bridgeLazyImport + bridgeLazyImport);
    }

    if (fault === 'wrong helper') {
      source = plan.bridge.APPLIED.replace(
        './public-cve-schema5-preservation.mjs',
        './unreviewed-helper.mjs',
      );
    }

    if (fault === 'foreign bytes') {
      source = plan.bridge.APPLIED + '\n// unreviewed change\n';
    }

    assert.throws(() => bridgeSource({ mode: 'APPLIED', source }), /Unreviewed or partial/);
    assert.throws(() => bridgeSource({ mode: 'PREPARED', source }), /Unreviewed or partial/);
  });
}
async function importCopy(source, path) {
  const url = new URL(path, import.meta.url);
  source = source
    .replaceAll('import.meta.url', JSON.stringify(url.href))
    .replace(
      /(from\s+|import\()(['"])(\.[^'"]+)\2/g,
      (_, prefix, quote, target) => prefix + quote + new URL(target, url).href + quote,
    );

  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

async function loadBridge(t, mode) {
  const plan = sourcePlan(),
    wired = bridgeSource({ mode, source: plan.bridge[mode] });

  if (mode === 'PREPARED') {
    return importCopy(wired, './public-cve-bridge.mjs');
  }

  // Import exact APPLIED bytes from a real disposable source tree. All production
  // predicates/imports remain untouched; only the two reviewed wiring files differ.
  const root = temporary(t),
    sourceBuild = await importCopy(plan.closure.APPLIED, './public-llm-source-build.mjs');
  const read = (name) =>
    name === 'scripts/public-cve-bridge.mjs'
      ? wired
      : name === 'scripts/public-llm-source-build.mjs'
        ? plan.closure.APPLIED
        : fs.readFileSync(join(ROOT, name), 'utf8');
  const closure = sourceBuild.discoverModuleApiExecutionClosure(ROOT, read);
  for (const name of closure.modules) {
    const path = join(root, name);
    fs.mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path, read(name), { flag: 'wx', mode: 0o600 });
    assert.equal(fs.readFileSync(path, 'utf8'), read(name));
  }
  fs.symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'), 'dir');
  assert.equal(
    sourceHash(fs.readFileSync(join(root, 'scripts/public-cve-bridge.mjs'), 'utf8')),
    reviewed.bridge.APPLIED,
  );
  assert.equal(
    sourceHash(fs.readFileSync(join(root, 'scripts/public-llm-source-build.mjs'), 'utf8')),
    reviewed.closure.APPLIED,
  );

  return import(pathToFileURL(join(root, 'scripts/public-cve-bridge.mjs')).href);
}

for (const fault of [null, 'writable-mount', 'copy-up', 'helper-env', 'epoch']) {
  test('prepared production bridge helper identity: ' + (fault ?? 'valid'), async (t) => {
    const f = currentLlmBridgeFixture(t),
      name = `${PROJECT}-llm-${'a'.repeat(32)}-fenced`;
    f.llmPrograms = { ...f.llmPrograms, PUBLIC_LLM_BACKUP_PROGRAM: PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM };
    await f.llmDocker(cveRefreshLlmHelperArguments(name, f.images.api.Id));
    f.fault = fault;
    const c = JSON.parse(await f.llmDocker(['container', 'inspect', name]))[0];

    if (fault === 'epoch') {
      c.RestartCount = 1;
    }

    if (fault) {
      assert.throws(() => validateCveRefreshLlmHelper(c, name, f.images.api, 'backup', 'created'));
    } else {
      assert.doesNotThrow(() => validateCveRefreshLlmHelper(c, name, f.images.api, 'backup', 'created'));
    }
  });
}

for (const mode of ['PREPARED', 'APPLIED']) {
  test(`${mode} production bridge rejects foreign volume source before helper start and retains HOLD`, async (t) => {
    const f = currentLlmBridgeFixture(t);
    f.llmPrograms = { ...f.llmPrograms, PUBLIC_LLM_BACKUP_PROGRAM: PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM };
    f.fault = 'volume-source';
    const { createPublicCveBridge } = await loadBridge(t, mode);
    const integration = createPublicCveBridge({ Database: DB, statfs: () => ({ bavail: 20e9, bsize: 1 }) });
    await assert.rejects(f.refresh([], { integration, docker: f.llmDocker, run: f.llmRun }));
    assert.equal(f.helperEvents.filter((event) => event === 'create').length, 1);
    assert.equal(f.helperEvents.filter((event) => event === 'start').length, 0);
    assert.ok(fs.existsSync(join(f.stand, '.operation.lock')));
    for (const role of ['web', 'api']) {
      assert.equal(f.containers.find((c) => c.Name === `/${PROJECT}-${role}-1`).State.Running, false);
    }
  });
}

for (const mode of ['PREPARED', 'APPLIED']) {
  test(`${mode} wired bridge preserves populated A3, paid UNKNOWN and retained summaries through real native workflow`, async (t) => {
    const f = currentLlmBridgeFixture(t);
    const donor = join(f.root, 'populated-auth.sqlite');
    seedA3Auth(donor);
    fs.copyFileSync(donor, f.sourcePaths.auth);
    fs.chmodSync(f.sourcePaths.auth, 0o600);
    const summaries = seedRetainedSummaries(f.llmPaths.auth),
      paid = seedPaidUnknown(f.llmPaths.ledger);
    const stores = () =>
      Object.fromEntries(
        Object.entries({ ...f.sourcePaths, history: f.llmPaths.auth, quota: f.llmPaths.ledger }).map(
          ([kind, path]) => [kind, dump(path)],
        ),
      );
    const before = stores();
    f.llmPrograms = {
      ...f.llmPrograms,
      PUBLIC_LLM_BACKUP_PROGRAM: PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM,
      backupLlmSqlite: async (_DB, _io, _crypto, _paths, output) => {
        const backup = join(f.root, 'prepared-native-' + crypto.randomBytes(8).toString('hex'));
        fs.mkdirSync(backup, { mode: 0o700 });
        const result = runBackup({ sources: dirname(f.llmPaths.auth), backup });
        assert.equal(result.status, 0, result.stderr);
        for (const role of ['auth', 'ledger']) {
          fs.copyFileSync(
            join(backup, 'llm', role + '.sqlite'),
            join(output, role + '.sqlite'),
            fs.constants.COPYFILE_EXCL,
          );
        }

        return JSON.parse(fs.readFileSync(join(backup, 'llm/ready.json')));
      },
    };
    const { createPublicCveBridge } = await loadBridge(t, mode);
    const integration = createPublicCveBridge({ Database: DB, statfs: () => ({ bavail: 20e9, bsize: 1 }) });
    const result = await f.refresh([], { integration, docker: f.llmDocker, run: f.llmRun });
    assert.equal(result.outcome, 'activated');
    assert.deepEqual(stores(), before);
    assertRichWitness(
      { auth: f.sourcePaths.auth, history: f.llmPaths.auth, quota: f.llmPaths.ledger },
      { summaries, paid },
      5,
    );
    const creates = f.calls.filter((call) => call.args[0] === 'create');
    assert.equal(creates.length, 3);
    assert.ok(creates.every((call) => call.args.at(-1) === PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM));
    assert.ok(
      !f.calls.some((call) => call.args.some((arg) => String(arg).includes('migrate-history-v4-to-v5'))),
    );
  });
}

for (const mode of ['PREPARED', 'APPLIED']) {
  test(`${mode} current source closure admits exact new helper; separate OLD allowlist still refuses`, async () => {
    const plan = sourcePlan(),
      bridge = bridgeSource({ mode, source: plan.bridge[mode] }),
      helper = 'scripts/public-cve-schema5-preservation.mjs';
    const read = (name) =>
      name === 'scripts/public-cve-bridge.mjs'
        ? bridge
        : name === 'scripts/public-llm-source-build.mjs'
          ? plan.closure.APPLIED
          : fs.readFileSync(join(ROOT, name), 'utf8');
    const old = await importCopy(plan.closure.PREPARED, './public-llm-source-build.mjs');
    assert.throws(() => old.discoverModuleApiExecutionClosure(ROOT, read));
    const candidate = await importCopy(plan.closure.APPLIED, './public-llm-source-build.mjs');
    for (const [discover, modules, edges] of [
      [candidate.discoverOpenAiExecutionClosure, 28, 84],
      [candidate.discoverModuleApiExecutionClosure, 30, 86],
    ]) {
      const closure = discover(ROOT, read);
      assert.equal(closure.modules.length, modules);
      assert.equal(closure.edges.length, edges);
      assert.ok(closure.modules.includes(helper));
      assert.ok(closure.edges.includes('scripts/public-cve-bridge.mjs -> ' + helper));
      assert.ok(!closure.modules.some((name) => name.includes('test_public_cve_schema5')));
    }
  });
}
