import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse as parseQuery } from 'node:querystring';
import test, { type TestContext } from 'node:test';
import { HttpException, RequestMethod } from '@nestjs/common';
import { HEADERS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import Database from 'better-sqlite3';
import { AuthStore } from '../auth/auth.store.js';
import { parseGitHubCommitUrl } from '../github/github-commit-reference.js';
import { LedgerStore } from '../ledger/ledger-store.js';
import type { BrowserRequest } from '../llm/browser-identity.js';
import { ScanHistoryController } from './scan-history.controller.js';

const publicOrigin = 'http://127.0.0.1:8081';
const reference = parseGitHubCommitUrl(`https://github.com/Example/Match_Label/commit/${'A'.repeat(40)}`)!;
const registry = 'registry-1.docker.io';
const digest = `sha256:${'b'.repeat(64)}` as const;
const platform = 'linux/amd64';

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'scan-history-'));
  const env = {
    AUTH_DB_PATH: join(dir, 'accounts.sqlite'),
    SCAN_LEDGER_PATH: join(dir, 'ledger.sqlite'),
    AUTH_ORIGIN: publicOrigin,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
    SCAN_ANALYST_REVIEWS_ENABLED: 'false',
  };
  const previous = Object.entries(env).map(([key]) => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  const auth = new AuthStore();
  const store = new LedgerStore();
  const raw = new Database(env.SCAN_LEDGER_PATH);
  t.after(() => {
    try {
      raw.close();
      store.onModuleDestroy();
      auth.onModuleDestroy();
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
  const ledger = store.ledger;
  assert.ok(ledger);
  const controller = new ScanHistoryController(auth, store, publicOrigin);
  return {
    auth, controller, ledger, raw,
    list: (req: BrowserRequest, query = '') => controller.list(req, parseQuery(query)),
    image: (subject: string, repository: string, scope?: string) =>
      ledger.enqueue({ subject, idempotencyKey: repository, registry, repository, digest, platform, scope }).scanId,
    async login(name: string) {
      const user = await auth.register(`${name}@example.invalid`, 'fixture-scan-history-password');
      assert.ok(user);
      const token = auth.createAuthenticatedSession(user);
      const request: BrowserRequest = { headers: { cookie: `demo_session=${token}` }, socket: {} };
      return { subject: user.id, request };
    },
  };
}

function errorResponse(status: number, errorCode: string) {
  return (error: unknown) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    assert.deepEqual(error.getResponse(), { errorCode });
    return true;
  };
}

test('history merges owned scan metadata and leaves legacy list projections intact', async t => {
  const { ledger, raw, list, image, login } = fixture(t);
  const alice = await login('alice');
  const bob = await login('bob');
  const legacyImage = image(alice.subject, 'library/match_label', 'legacy');
  assert.equal(ledger.cancel(legacyImage, alice.subject), 'cancelled');
  raw.prepare("UPDATE scans SET created_at='unknown' WHERE id=?").run(legacyImage);
  const github = ledger.enqueueGitHubScan(alice.subject, 'github-scan', reference).scanId;
  const job = ledger.claim();
  assert.ok(job);
  assert.equal(job.scanId, github);
  assert.equal(ledger.finishGitHubScan(job, { failureCode: 'SOURCE_SCAN_FAILED' }), true);
  raw.prepare("UPDATE scan_archive_results SET report='invalid fixture report' WHERE scan_id=?").run(github);
  const latestImage = image(alice.subject, 'library/matchxlabel');
  const foreign = image(bob.subject, 'library/match_label');

  const imageList = ledger.list(alice.subject);
  const githubList = ledger.listGitHubScans(alice.subject);
  const legacyTarget = `${registry}/library/match_label@${digest}`;
  const latestTarget = `${registry}/library/matchxlabel@${digest}`;
  const latestDate = imageList.scans[0].createdAt;
  const githubDate = githubList.scans[0].createdAt;
  assert.ok(latestDate && githubDate);
  assert.deepEqual(imageList, {
    scans: [
      { scanId: latestImage, state: 'queued', digest, platform, targetLabel: latestTarget, createdAt: latestDate },
      { scanId: legacyImage, state: 'cancelled', digest, platform, targetLabel: legacyTarget },
    ],
    nextCursor: null,
  });
  assert.deepEqual(githubList, {
    scans: [{ scanId: github, state: 'failed', commitUrl: reference.url, createdAt: githubDate }],
    nextCursor: null,
  });

  const latestRow = { scanId: latestImage, source: 'image', target: latestTarget, state: 'queued', createdAt: latestDate };
  const githubRow = { scanId: github, source: 'github', target: reference.url, state: 'failed', createdAt: githubDate };
  const legacyRow = { scanId: legacyImage, source: 'image', target: legacyTarget, state: 'cancelled', createdAt: null };
  assert.deepEqual(list(alice.request), { scans: [latestRow, githubRow, legacyRow], nextCursor: null });
  assert.deepEqual(list(alice.request, 'source=all&q=MATCH_LABEL'), { scans: [githubRow, legacyRow], nextCursor: null });
  assert.deepEqual(list(alice.request, 'source=github&state=failed&q=HTTPS%3A%2F%2FGITHUB.COM'), {
    scans: [githubRow], nextCursor: null,
  });
  assert.deepEqual(list(alice.request, 'q=%25'), { scans: [], nextCursor: null });
  assert.deepEqual(list(bob.request).scans.map(row => row.scanId), [foreign]);
});

test('history filters before the 25-row cap and continues from first event order', async t => {
  const { ledger, list, image, login } = fixture(t);
  const alice = await login('alice');
  const bob = await login('bob');
  const oldest = image(alice.subject, 'library/match_label-oldest');
  const expected: string[] = [];
  for (let index = 0; index < 28; index++) {
    const scanId = image(alice.subject, `library/match_label-${index}`);
    assert.equal(ledger.cancel(scanId, alice.subject), 'cancelled');
    expected.unshift(scanId);
    const excluded = image(alice.subject, `library/other-${index}`);
    assert.equal(ledger.cancel(excluded, alice.subject), 'cancelled');
  }
  const queued = image(alice.subject, 'library/match_label-queued');
  const github = ledger.enqueueGitHubScan(alice.subject, 'github-scan', reference).scanId;
  ledger.cancelGitHubScan(github, alice.subject);
  const foreign = image(bob.subject, 'library/match_label');
  ledger.cancel(foreign, bob.subject);

  const filters = 'source=image&state=cancelled&q=MATCH_LABEL';
  const first = list(alice.request, filters);
  assert.deepEqual(first.scans.map(row => row.scanId), expected.slice(0, 25));
  assert.ok(first.nextCursor);
  const cursor = `&cursor=${encodeURIComponent(first.nextCursor)}`;
  const [version, bound, before, hash] = Buffer.from(first.nextCursor, 'base64url').toString('utf8').split(':');
  const altered = Buffer.from(`${version}:${Number(bound) + 1}:${before}:${hash}`).toString('base64url');
  assert.throws(() => list(alice.request, `${filters}&cursor=${altered}`), errorResponse(400, 'INVALID_PAGINATION'));
  assert.throws(() => list(bob.request, filters + cursor), errorResponse(400, 'INVALID_PAGINATION'));
  for (const changed of ['source=all&state=cancelled&q=MATCH_LABEL', 'source=image&state=queued&q=MATCH_LABEL',
    'source=image&state=cancelled&q=other']) {
    assert.throws(() => list(alice.request, changed + cursor), errorResponse(400, 'INVALID_PAGINATION'));
  }

  ledger.cancel(oldest, alice.subject);
  ledger.cancel(queued, alice.subject);
  const inserted = image(alice.subject, 'library/match_label-new');
  ledger.cancel(inserted, alice.subject);
  const next = list(alice.request, 'source=image&state=cancelled&q=match_label' + cursor);
  assert.deepEqual(next.scans.map(row => row.scanId), [...expected.slice(25), oldest]);
  assert.equal(next.nextCursor, null);
});

test('history requires an authorized browser session and rejects invalid query fields and cursors', async t => {
  const { auth, controller, list, login } = fixture(t);
  const { request } = await login('alice');
  assert.equal(Reflect.getMetadata(PATH_METADATA, ScanHistoryController), 'api/v1/browser/scan-history');
  assert.equal(Reflect.getMetadata(METHOD_METADATA, controller.list), RequestMethod.GET);
  assert.deepEqual(Reflect.getMetadata(HEADERS_METADATA, controller.list), [{ name: 'Cache-Control', value: 'no-store' }]);
  assert.throws(() => list({ headers: {}, socket: {} }, 'source=unknown'), errorResponse(401, 'UNAUTHORIZED'));
  for (const header of [{ authorization: 'Bearer fixture' }, { 'sec-fetch-site': 'cross-site' }]) {
    assert.throws(() => list({ ...request, headers: { ...request.headers, ...header } }),
      errorResponse(403, 'INVALID_BROWSER_REQUEST'));
  }
  process.env.AUTH_ORIGIN = 'http://127.0.0.1:8080';
  assert.throws(() => list(request), errorResponse(403, 'SCAN_ACCESS_DISABLED'));
  process.env.AUTH_ORIGIN = publicOrigin;

  for (const query of ['source=', 'source=IMAGE', 'source=image&source=github', 'state=all', 'state=queued&state=failed',
    'q=x&q=y', 'q%5Bname%5D=x', 'q=%00', `q=${'x'.repeat(257)}`, `q=${encodeURIComponent('é'.repeat(129))}`,
    'subject=bob', 'limit=20', '__proto__=x']) {
    assert.throws(() => list(request, query), errorResponse(400, 'INVALID_SCAN_HISTORY_QUERY'), query);
  }
  for (const query of ['cursor=', 'cursor=1%3A1', 'cursor=bad&cursor=also-bad', `cursor=${'a'.repeat(107)}`]) {
    assert.throws(() => list(request, query), errorResponse(400, 'INVALID_PAGINATION'), query);
  }
  assert.deepEqual(list(request, `q=${'x'.repeat(256)}`), { scans: [], nextCursor: null });

  delete process.env.SCAN_LEDGER_PATH;
  const unavailable = new ScanHistoryController(auth, new LedgerStore(), publicOrigin);
  assert.throws(() => unavailable.list(request, {}), errorResponse(503, 'SCAN_HISTORY_UNAVAILABLE'));
});
