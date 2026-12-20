import test from 'node:test';
import assert from 'node:assert/strict';
import {
  modeOf,
  policyMatches,
  readinessMatches,
  allowedRead,
  OneShotGate,
  MODEL,
  SCAN,
  BASE,
  ORIGIN,
  QUESTION,
  contracts,
  fingerprint,
  corpusSuffix,
  collectVulnCorpus,
  CORPUS_LIMIT,
  CORPUS_MAX_PAGES,
  MANUAL_GET_PLAN,
  FULL_PAIR_MANUAL_GETS,
  MANUAL_GET_BUDGET,
  safeDeniedRoute,
  evidenceRecordName,
  resumeEligible,
  disableAutomationUi,
  RESUME_GET_PLAN,
} from './native-h7v3-paid-sol.mjs';
import { allowedApiGet } from './public-product-live.mjs';
const c = () => ({
  scanId: SCAN,
  digest: 'sha256:' + 'a'.repeat(64),
  platform: 'linux/amd64',
  reportVersion: 'b'.repeat(64),
  policyVersion: 'c'.repeat(64),
  enabled: true,
  epoch: '00000000-0000-4000-8000-000000000001',
  revision: 0,
  disclosure: {
    provider: 'OpenAI',
    model: MODEL,
    monetaryLimit: 'uncapped',
    requestBudgetMicros: null,
    userBudgetMicros: null,
    scanBudgetMicros: null,
    costBasis: 'server-estimated-configured-rates-not-invoice',
    retention: 'no-training',
    zeroDataRetentionVerified: false,
  },
});
const ready = () => ({
  ...c(),
  status: 'locally-configured',
  localReady: true,
  blockers: [],
  provider: { name: 'OpenAI', model: MODEL, status: 'configured-unprobed', liveVerified: false },
  credential: 'environment-valid',
  accounting: 'configured',
  history: 'available',
  quota: 'available',
  requiresConsent: true,
  acceptsCredentials: false,
  generationVerified: false,
});
const state = () => ({ summary: 0, chat: 0, summarySucceeded: false });
const body = (ctx = c()) => ({
  reportVersion: ctx.reportVersion,
  consent: { accepted: true, policyVersion: ctx.policyVersion },
});
const chatBody = (ctx = c()) => ({
  ...body(ctx),
  epoch: ctx.epoch,
  revision: ctx.revision,
  mutationId: '00000000-0000-4000-8000-000000000002',
  question: QUESTION,
});
const corpusPage = (offset, total = 440) => ({
  findingCount: total,
  findings: Array.from({ length: Math.min(CORPUS_LIMIT, total - offset) }, (_, i) => ({
    findingId: 'vuln-' + (offset + i + 1).toString(16).padStart(64, '0'),
  })),
  nextCursor: offset + CORPUS_LIMIT >= total ? null : offset + CORPUS_LIMIT,
});
test('all exact corpus URLs use50 and pass the same actual guard;100 remains forbidden', () => {
  for (let cursor = 0; cursor <= 400; cursor += 50) {
    const url = ORIGIN + BASE + corpusSuffix(cursor);
    assert.equal(url, ORIGIN + BASE + `/vuln?cursor=${cursor}&limit=50`);
    assert.equal(allowedRead(url), true);
    assert.equal(allowedApiGet(url, new Set([SCAN])), true);
  }
  assert.equal(allowedRead(ORIGIN + BASE + '/vuln?cursor=0&limit=100'), false);
});
test('native440 corpus completes exactly9 permitted GET pages, unique440 findings', async () => {
  const calls = [];
  const result = await collectVulnCorpus(async (suffix) => {
    calls.push(suffix);
    assert.equal(allowedRead(ORIGIN + BASE + suffix), true);

    return corpusPage(Number(new URL(ORIGIN + BASE + suffix).searchParams.get('cursor')));
  }, 440);
  assert.equal(result.pages, 9);
  assert.equal(calls.length, 9);
  assert.equal(result.findings.size, 440);
  assert.equal(calls.at(-1), '/vuln?cursor=400&limit=50');
});
test('corpus rejects truncated terminal page rather than claiming completeness', async () => {
  await assert.rejects(
    collectVulnCorpus(async () => ({ ...corpusPage(0), nextCursor: null }), 440),
    /INCOMPLETE_CORPUS/,
  );
});
test('corpus rejects changed counts, oversize pages and duplicate native IDs', async () => {
  await assert.rejects(
    collectVulnCorpus(async () => ({ ...corpusPage(0), findingCount: 439 }), 440),
    /CORPUS_COUNT_CHANGED/,
  );
  const big = corpusPage(0);
  big.findings.push({ findingId: 'vuln-' + 'f'.repeat(64) });
  await assert.rejects(
    collectVulnCorpus(async () => big, 440),
    /CORPUS_PAGE_BOUND/,
  );
  const duplicate = corpusPage(0);
  duplicate.findings[1] = duplicate.findings[0];
  await assert.rejects(
    collectVulnCorpus(async () => duplicate, 440),
    /CORPUS_DUPLICATE_OR_INVALID_ID/,
  );
});
test('corpus rejects nonprogressing or opaque legacy cursor without retry', async () => {
  for (const nextCursor of [0, '50', 100]) {
    let calls = 0;
    await assert.rejects(
      collectVulnCorpus(async () => {
        calls++;

        return { ...corpusPage(0), nextCursor };
      }, 440),
      /CORPUS_CURSOR_PROGRESS/,
    );
    assert.equal(calls, 1);
  }
});
test('even endlessly continuing full corpus cannot exceed9 GETs', async () => {
  let calls = 0;
  await assert.rejects(
    collectVulnCorpus(async (suffix) => {
      calls++;
      const offset = Number(new URL(ORIGIN + BASE + suffix).searchParams.get('cursor'));

      return { ...corpusPage(offset, 450), nextCursor: offset + 50 };
    }, 450),
    /INCOMPLETE_CORPUS/,
  );
  assert.equal(calls, CORPUS_MAX_PAGES);
});
test('out-of-bound corpus count/cursor fails before any request', async () => {
  let calls = 0;
  for (const total of [0, -1, 451, NaN]) {
    await assert.rejects(
      collectVulnCorpus(async () => {
        calls++;
      }, total),
      /CORPUS_COUNT_BOUND/,
    );
  }
  assert.equal(calls, 0);
  for (const cursor of [-1, 1, 450, '50', Infinity]) {
    assert.throws(() => corpusSuffix(cursor), /CORPUS_CURSOR/);
  }
});
test('full pair GET arithmetic23 is bounded by minimal24 budget', () => {
  assert.equal(MANUAL_GET_PLAN.corpus, 9);
  assert.equal(
    Object.values(MANUAL_GET_PLAN).reduce((a, b) => a + b, 0),
    23,
  );
  assert.equal(FULL_PAIR_MANUAL_GETS, 23);
  assert.equal(MANUAL_GET_BUDGET, 24);
  assert.equal(MANUAL_GET_BUDGET - FULL_PAIR_MANUAL_GETS, 1);
});
test('denied metadata names only finite route path, never query/body/userinfo/unknown paths', () => {
  const marker = 'PRIVATE_SENTINEL';
  const own = safeDeniedRoute(
    'http://user:' + marker + '@127.0.0.1:8081' + BASE + '/vuln?token=' + marker,
    'GET',
  );
  assert.deepEqual(own, { origin: 'same', method: 'GET', path: '/api/v1/browser/scans/:own/vuln' });
  for (const url of [
    ORIGIN + '/secret-' + marker + '?key=' + marker,
    'https://' + marker + '.invalid/path?token=' + marker,
    ORIGIN + '/api/v1/browser/scans/' + marker + '/vuln',
  ]) {
    const result = safeDeniedRoute(url, 'POST');
    assert.equal(JSON.stringify(result).includes(marker), false);
    assert.equal(JSON.stringify(result).includes('?'), false);
    assert.deepEqual(Object.keys(result).sort(), ['method', 'origin', 'path']);
  }
});
test('unique per-attempt evidence names cannot overwrite legacy576 mode evidence', () => {
  const a = evidenceRecordName('generate', '00000000-0000-4000-8000-000000000001'),
    b = evidenceRecordName('generate', '00000000-0000-4000-8000-000000000002');
  assert.notEqual(a, b);
  assert.notEqual(a, 'generate-evidence.json');
  assert.match(a, /^generate-[a-f0-9-]+-evidence\.json$/);
  assert.throws(() => evidenceRecordName('../generate', '00000000-0000-4000-8000-000000000001'));
  assert.throws(() => evidenceRecordName('generate', '../legacy'));
});
const resumeState = () => ({ summary: 1, chat: 0, summarySucceeded: true, summaryHash: 'a'.repeat(64) });
test('resume-chat requires exact cleanup and one-chat GO, not full generate acknowledgements', () => {
  assert.equal(
    modeOf([
      '--resume-chat',
      '--ack-coordinator-cleanup-go',
      '--ack-coordinator-chat-go',
      '--ack-paid-uncapped',
      '--ack-one-chat-only',
    ]),
    'resume-chat',
  );
  assert.throws(() =>
    modeOf(['--resume-chat', '--ack-coordinator-chat-go', '--ack-paid-uncapped', '--ack-one-chat-only']),
  );
  assert.throws(() => modeOf(['--resume-chat', '--ack-coordinator-paid-go', '--ack-one-summary-one-chat']));
});
test('resume requires preserved successful summary hash and unspent chat', () => {
  assert.equal(resumeEligible(resumeState()), true);
  for (const patch of [
    { summary: 0 },
    { summary: 2 },
    { chat: 1 },
    { summarySucceeded: false },
    { summaryHash: null },
    { summaryHash: 'invalid' },
  ]) {
    assert.equal(Boolean(resumeEligible({ ...resumeState(), ...patch })), false);
  }
});
test('chat-only resume gate never arms or consumes summary and preserves existing summary state', async () => {
  const s = resumeState(),
    before = structuredClone(s),
    g = new OneShotGate(s, async () => {}, { chatOnly: true });
  assert.throws(() => g.arm('summary', c()), /RESUME_CHAT_ONLY/);
  assert.equal(await g.consume(BASE + '/llm/summary', body()), false);
  g.permit = { kind: 'summary', c: c() };
  assert.equal(await g.consume(BASE + '/llm/summary', body()), false);
  assert.deepEqual(s, before);
});
test('resume accepts exactly one fresh-consent chat and never permits repeat', async () => {
  const s = resumeState();
  let saved;
  const g = new OneShotGate(
    s,
    async () => {
      saved = structuredClone(s);
    },
    { chatOnly: true },
  );
  g.arm('chat', c());
  assert.equal(await g.consume(BASE + '/llm/chat', chatBody()), 'chat');
  assert.equal(saved.summary, 1);
  assert.equal(saved.summaryHash, 'a'.repeat(64));
  assert.equal(saved.chat, 1);
  assert.equal(await g.consume(BASE + '/llm/chat', chatBody()), false);
  assert.throws(() => g.arm('chat', c()), /RESUME_CHAT_ONLY/);
});
test('read-only cleanup and reload phase keeps resume gate halted', async () => {
  const g = new OneShotGate(resumeState(), async () => {}, { chatOnly: true });
  g.halted = true;
  assert.throws(() => g.arm('chat', c()), /PERMIT_POLICY/);
  assert.equal(await g.consume(BASE + '/llm/chat', chatBody()), false);
  assert.equal(await g.consume(BASE + '/llm/summary', body()), false);
});
test('resume GET plan23 remains within24 without blanket allowlist', () => {
  assert.equal(
    Object.values(RESUME_GET_PLAN).reduce((a, b) => a + b, 0),
    23,
  );
  assert.equal(RESUME_GET_PLAN.corpus, 9);
  assert.equal(MANUAL_GET_BUDGET, 24);
});
function preferencesFixture(initialOpen = false, clickOpens = true) {
  const events = [],
    values = { summary: 'on', language: 'ru' };
  let open = initialOpen;
  const select = (kind) => ({
    selectOption: async (value) => {
      assert.equal(open, true);
      events.push('select-' + kind + ':' + value);
      values[kind] = value;
    },
    inputValue: async () => values[kind],
  });
  const prefs = {
    waitFor: async () => assert.equal(open, true),
    getByLabel: (label) => select(label === 'ИИ-разбор' ? 'summary' : 'language'),
    getByRole: (role) =>
      role === 'status'
        ? { waitFor: async () => {}, innerText: async () => 'Настройки сохранены' }
        : {
            click: async () => {
              assert.equal(open, true);
              events.push('save');
            },
          },
  };
  const details = {
    waitFor: async () => {},
    getAttribute: async () => (open ? '' : null),
    locator: (selector) => {
      assert.equal(selector, ':scope > summary');

      return {
        click: async () => {
          events.push('open');

          if (clickOpens) {
            open = true;
          }
        },
      };
    },
    getByRole: () => {
      assert.equal(open, true);

      return prefs;
    },
  };
  const page = {
    goto: async (url) => {
      assert.equal(url, ORIGIN + '/account');
      events.push('account');
    },
    locator: (selector) => {
      assert.equal(selector, 'details.demo-auth__preferences');

      return details;
    },
  };

  return { page, events, values };
}

test('cleanup opens exact account disclosure BEFORE selection/save', async () => {
  const f = preferencesFixture();
  const steps = [];
  await disableAutomationUi(f.page, (s) => steps.push(s));
  assert.deepEqual(f.events, ['account', 'open', 'select-summary:off', 'select-language:original', 'save']);
  assert.deepEqual(f.values, { summary: 'off', language: 'original' });
  assert.equal(steps.at(-1), 'preferences-off-confirmed');
});
test('cleanup does not toggle an already open details closed', async () => {
  const f = preferencesFixture(true);
  await disableAutomationUi(f.page);
  assert.deepEqual(f.events, ['account', 'select-summary:off', 'select-language:original', 'save']);
});
test('failed disclosure opening stops before any select/save', async () => {
  const f = preferencesFixture(false, false);
  await assert.rejects(disableAutomationUi(f.page), /PREFERENCES_DISCLOSURE_NOT_OPEN/);
  assert.deepEqual(f.events, ['account', 'open']);
});
test('default mode is inert and does not request live execution', () => assert.equal(modeOf([]), 'inert'));
test('preflight requires exact coordinator postdeploy acknowledgement', () => {
  assert.equal(modeOf(['--preflight', '--ack-coordinator-postdeploy-go']), 'preflight');
  assert.throws(() => modeOf(['--preflight']));
});
test('paid mode requires separate explicit uncapped pair acknowledgement', () => {
  assert.equal(
    modeOf(['--generate', '--ack-coordinator-paid-go', '--ack-paid-uncapped', '--ack-one-summary-one-chat']),
    'generate',
  );
  assert.throws(() => modeOf(['--generate', '--ack-coordinator-postdeploy-go']));
});
test('unknown arguments and fake generic GO rejected', () => {
  assert.throws(() => modeOf(['--run']));
  assert.throws(() => modeOf(['--generate', '--GO']));
});
test('verify is distinct GET-only mode', () =>
  assert.equal(modeOf(['--verify-reload', '--ack-coordinator-readonly-go']), 'verify'));
test('only current direct OpenAI uncapped policy accepted', () => {
  assert.equal(policyMatches(c()), true);
  for (const patch of [
    { provider: 'OpenRouter' },
    { model: 'other' },
    { monetaryLimit: 'capped' },
    { requestBudgetMicros: 1 },
    { userBudgetMicros: 1 },
    { scanBudgetMicros: 1 },
    { zeroDataRetentionVerified: true },
  ]) {
    const v = c();
    Object.assign(v.disclosure, patch);
    assert.equal(policyMatches(v), false);
  }
});
test('disabled or missing policy not consent', () => {
  assert.equal(policyMatches({ ...c(), enabled: false }), false);
  assert.equal(policyMatches({ ...c(), policyVersion: null }), false);
});
test('readiness requires exact binding and locally-configured provider/accounting/history/quota', () => {
  assert.equal(readinessMatches(ready(), c()), true);
  for (const patch of [
    { localReady: false },
    { blockers: ['history-store-unavailable'] },
    { accounting: 'unavailable' },
    { history: 'unavailable' },
    { quota: 'unavailable' },
    { requiresConsent: false },
    { acceptsCredentials: true },
    { generationVerified: true },
    { reportVersion: 'd'.repeat(64) },
    { credential: 'unavailable' },
  ]) {
    assert.equal(readinessMatches({ ...ready(), ...patch }, c()), false);
  }
});
test('readiness409 error is not inferred ready', () =>
  assert.equal(readinessMatches({ errorCode: 'LLM_REPORT_UNAVAILABLE' }, c()), false));
test('only same scan/read routes; no8080/foreign IDs/credentials/redirect targets', () => {
  assert.equal(allowedRead(ORIGIN + BASE), true);
  assert.equal(allowedRead(ORIGIN + BASE + '/llm/readiness'), true);
  for (const url of [
    'http://127.0.0.1:8080' + BASE,
    ORIGIN + '/api/v1/browser/scans/00000000-0000-4000-8000-000000000001/llm/readiness',
    'https://example.com' + BASE,
    'http://user:pass@127.0.0.1:8081' + BASE,
    ORIGIN + BASE + '#x',
  ]) {
    assert.equal(allowedRead(url), false);
  }
});
test('unarmed gate blocks every paid operation', async () =>
  assert.equal(await new OneShotGate(state(), async () => {}).consume(BASE + '/llm/summary', body()), false));
test('chat cannot be armed before successfully validated summary', () =>
  assert.throws(() => new OneShotGate(state(), async () => {}).arm('chat', c())));
test('wrong consent, old policy and extra body keys rejected', async () => {
  const g = new OneShotGate(state(), async () => {});
  g.arm('summary', c());
  for (const b of [
    { ...body(), consent: { accepted: false, policyVersion: c().policyVersion } },
    { ...body(), consent: { accepted: true, policyVersion: 'e'.repeat(64) } },
    { ...body(), legacyFreeConsent: true },
  ]) {
    assert.equal(await g.consume(BASE + '/llm/summary', b), false);
  }
});
test('translation and endpoint mismatch never consume permit', async () => {
  const g = new OneShotGate(state(), async () => {});
  g.arm('summary', c());
  assert.equal(await g.consume(BASE + '/llm/translation', body()), false);
  assert.equal(await g.consume(BASE + '/llm/chat', body()), false);
});
test('counter durably reserved before caller can continue request', async () => {
  const s = state();
  let persisted;
  const g = new OneShotGate(s, async () => {
    persisted = structuredClone(s);
  });
  g.arm('summary', c());
  assert.equal(await g.consume(BASE + '/llm/summary', body()), 'summary');
  assert.equal(persisted.summary, 1);
  assert.equal(await g.consume(BASE + '/llm/summary', body()), false);
  assert.throws(() => g.arm('summary', c()));
});
test('failed dispatch ledger write spends attempt and halts; never returns allow', async () => {
  const s = state(),
    g = new OneShotGate(s, async () => {
      throw Error('disk');
    });
  g.arm('summary', c());
  await assert.rejects(g.consume(BASE + '/llm/summary', body()), /DISPATCH_LEDGER_WRITE_FAILED/);
  assert.equal(s.summary, 1);
  assert.equal(g.halted, true);
  assert.equal(await g.consume(BASE + '/llm/summary', body()), false);
});
test('concurrent duplicate summary cannot spend twice', async () => {
  const s = state();
  let release;
  const pending = new Promise((r) => (release = r));
  const g = new OneShotGate(s, () => pending);
  g.arm('summary', c());
  const first = g.consume(BASE + '/llm/summary', body());
  assert.equal(await g.consume(BASE + '/llm/summary', body()), false);
  release();
  assert.equal(await first, 'summary');
  assert.equal(s.summary, 1);
});
test('exact chat consent/question/revision/epoch required; max one', async () => {
  const s = { summary: 1, chat: 0, summarySucceeded: true },
    g = new OneShotGate(s, async () => {});
  g.arm('chat', c());
  for (const patch of [
    { question: 'different' },
    { revision: 1 },
    { epoch: '00000000-0000-4000-8000-000000000003' },
    { mutationId: 'invalid' },
  ]) {
    assert.equal(await g.consume(BASE + '/llm/chat', { ...chatBody(), ...patch }), false);
  }
  assert.equal(await g.consume(BASE + '/llm/chat', chatBody()), 'chat');
  assert.equal(s.chat, 1);
  assert.throws(() => g.arm('chat', c()));
});
test('halted reload gate denies all POST even when old permit survives', async () => {
  const g = new OneShotGate(state(), async () => {});
  g.arm('summary', c());
  g.halted = true;
  assert.equal(await g.consume(BASE + '/llm/summary', body()), false);
});
test('durability hash ignores object key order, preserves arrays and content changes', () => {
  assert.equal(fingerprint({ a: 1, b: { c: 2, d: 3 } }), fingerprint({ b: { d: 3, c: 2 }, a: 1 }));
  assert.notEqual(fingerprint([1, 2]), fingerprint([2, 1]));
  assert.notEqual(fingerprint({ a: 1 }), fingerprint({ a: 2 }));
});
test('actual current DTO/frame parser/language guard import offline', async () => {
  const t = await contracts();
  assert.equal(typeof t.summary.summaryReplySchema.safeParse, 'function');
  assert.equal(typeof t.chat.createChatFrameParser, 'function');
  assert.equal(typeof t.chat.chatHistorySchema.safeParse, 'function');
  assert.equal(t.language.publicReportLanguageFailure('Требуется дополнительная проверка.', []), undefined);
  assert.notEqual(t.language.publicReportLanguageFailure('Please update dependencies.', []), undefined);
});
