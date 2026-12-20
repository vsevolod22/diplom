import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

// Deliberately does not import app bootstrap, Vite config, backend, dotenv, stores or live helpers.
assert.equal(process.version, 'v23.11.0');
const root = fileURLToPath(new URL('../', import.meta.url));
const startedAt = new Date().toISOString();
const directory = resolve(root, 'test-results/release-20261114-realtime', startedAt.replaceAll(':', '-'));
await mkdir(directory, { recursive: true });
const requireVite = createRequire(import.meta.resolve('vite'));
const { build } = requireVite('esbuild');
const compiled = await build({
  absWorkingDir: root,
  entryPoints: ['tests-e2e/release-realtime.renderer.tsx'],
  bundle: true,
  write: false,
  metafile: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
  jsx: 'automatic',
  alias: { '@': resolve(root, 'src') },
  loader: { '.css': 'empty', '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"test"', 'import.meta.env': '{}' },
  logLevel: 'silent',
});
const bundle = compiled.outputFiles[0].text;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sourcePaths = [
  ...Object.keys(compiled.metafile.inputs).filter((path) => path.startsWith('src/')),
  'tests-e2e/release-realtime.mjs',
  'tests-e2e/release-realtime.renderer.tsx',
].sort();
const fingerprint = async (paths) =>
  Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, hash(await readFile(resolve(root, path)))])),
  );
const sourceBefore = await fingerprint(sourcePaths);
const id = '00000000-0000-4000-8000-000000000036';
const scanPath = `/api/v1/browser/scans/${id}`;
const target = 'registry-1.docker.io/library/node:22.14.0-alpine3.21';
const consentName = /Подтверждаю выбранную цель/;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const safety = {
  allowedTransport: 'owned ephemeral IPv4 loopback HTTP only',
  unexpected: [],
  pageErrors: [],
  requestCount: 0,
  fixtureScanPosts: 0,
  fixtures: [],
};
const results = [];
const browser = await chromium.launch({
  headless: true,
  env: { HOME: homedir(), TMPDIR: tmpdir(), PATH: '/usr/bin:/bin' },
  args: [
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ],
});
const json = (res, status, body) => {
  if (res.destroyed) {
    return;
  }

  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
async function fixture() {
  const state = {
    auth: [],
    eligibility: [],
    posts: [],
    gets: [],
    streams: [],
    hold: false,
    held: [],
    eligible: true,
    eligibilityStatus: 200,
    scanState: 'running',
    streamMode: 'hold',
    activeStreams: 0,
    maxStreams: 0,
  };
  const serverErrors = [];
  const server = createServer((req, res) => {
    void serve(req, res).catch((error) => {
      serverErrors.push(String(error.stack ?? error));
      json(res, 500, {});
    });
  });
  async function serve(req, res) {
    const url = new URL(req.url, 'http://fixture.invalid');
    const owner = /(?:^|; )release_realtime_owner=([^;]*)/.exec(req.headers.cookie ?? '')?.[1] ?? null;
    const log = { path: url.pathname, method: req.method, owner, at: Date.now() };
    safety.requestCount++;
    assert.equal(req.headers.authorization, undefined, 'no bearer/JWT transport');

    if (url.pathname === '/' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
      res.end(
        '<!doctype html><html lang="ru"><title>Isolated realtime fixture</title><div id="root"></div><script src="/renderer.js"></script></html>',
      );

      return;
    }

    if (url.pathname === '/renderer.js' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/javascript' });
      res.end(bundle);

      return;
    }

    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();

      return;
    }

    if (url.pathname === '/api/v1/auth/me' && req.method === 'GET') {
      state.auth.push(log);
      json(res, owner ? 200 : 401, owner ? { id: owner, email: `${owner}@example.invalid` } : {});

      return;
    }

    if (url.pathname === '/api/v1/browser/scans/images/eligibility' && req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const record = { ...log, body, aborted: false, held: state.hold };
      state.eligibility.push(record);
      res.on('close', () => {
        if (!res.writableEnded) {
          record.aborted = true;
        }
      });

      if (state.hold) {
        await new Promise((done) => state.held.push(done));
      }

      json(
        res,
        state.eligibilityStatus,
        state.eligibilityStatus === 200
          ? {
              imageReference: body.imageReference,
              eligible: state.eligible,
              reason: state.eligible ? 'READY' : 'SCANNER_UNAVAILABLE',
              eligibility: 'public-hub-profile',
              allowedCheckSets: state.eligible ? [['secret'], ['secret', 'sbom', 'vuln', 'config']] : [],
            }
          : { errorCode: 'SCANNER_UNAVAILABLE' },
      );

      return;
    }

    if (url.pathname === '/api/v1/browser/scans' && req.method === 'POST') {
      safety.fixtureScanPosts++;
      state.posts.push(log);
      // A tripwire, not an admission implementation. No scan/enqueue can occur in this process.
      json(res, 503, { errorCode: 'OFFLINE_NO_SCAN_IMPLEMENTATION' });

      return;
    }

    if (url.pathname === scanPath && req.method === 'GET') {
      state.gets.push({ ...log, state: state.scanState });
      json(res, owner ? 200 : 401, {
        scanId: id,
        state: state.scanState,
        checks: ['secret'],
        perCheck: { secret: null },
        result: null,
        digest: `sha256:${'a'.repeat(64)}`,
        platform: 'linux/amd64',
      });

      return;
    }

    if (url.pathname === `${scanPath}/events` && req.method === 'GET') {
      const index = state.streams.length;
      const record = {
        ...log,
        lastEventId: req.headers['last-event-id'] ?? null,
        sentIds: [],
        closed: false,
        status: !owner ? 401 : state.streamMode === 'replay' && index >= 2 ? 503 : 200,
      };
      state.streams.push(record);

      if (record.status !== 200) {
        json(res, record.status, { errorCode: 'OFFLINE_STREAM_UNAVAILABLE' });
        record.closed = true;

        return;
      }

      state.activeStreams++;
      state.maxStreams = Math.max(state.maxStreams, state.activeStreams);
      res.on('close', () => {
        record.closed = true;
        state.activeStreams--;
      });
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.flushHeaders();

      if (state.streamMode === 'replay') {
        // Independent fixture replay oracle: send only IDs strictly greater than the incoming cursor.
        const cursor = Number(record.lastEventId ?? 100);
        const eventId = [101, 102].find((value) => value > cursor);
        assert.equal(eventId, 101 + index);
        record.sentIds.push(eventId);
        const hint = {
          scanId: index ? '00000000-0000-4000-8000-000000000099' : id,
          state: 'completed',
          percent: null,
        };
        res.write(`retry: 100\nid: ${eventId}\nevent: sc`);
        await pause(20);
        res.end(`an\ndata: ${JSON.stringify(hint)}\n\n`);
      } else {
        res.write(': fixture heartbeat; no scan state\n\n');
      }

      return;
    }

    if (
      req.method === 'GET' &&
      (url.pathname.startsWith('/api/v1/browser/runtime/') ||
        (url.pathname.startsWith(`${scanPath}/`) && /\/(summary|chat|llm)(\/|$)/.test(url.pathname)))
    ) {
      json(res, 503, { errorCode: 'OFFLINE_UNAVAILABLE' });

      return;
    }

    safety.unexpected.push(log);
    json(res, 418, { errorCode: 'UNMATCHED_FIXTURE_REQUEST' });
  }

  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  const port = server.address().port;
  assert.ok(port !== 8080 && port !== 8081);
  const origin = `http://127.0.0.1:${port}`;
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1280, height: 900 },
  });
  context.setDefaultTimeout(5000);
  context.on('page', (page) => page.on('pageerror', (error) => safety.pageErrors.push(error.message)));
  await context.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin) {
      return route.continue();
    }

    safety.unexpected.push({ blockedExternal: route.request().url() });

    return route.abort('blockedbyclient');
  });
  const cookie = async (owner) => {
    await context.clearCookies();

    if (owner) {
      await context.addCookies([
        { name: 'release_realtime_owner', value: owner, url: origin, httpOnly: true, sameSite: 'Strict' },
      ]);
    }
  };
  await cookie('fixture-alice');
  const open = async (detail = false, clock = false) => {
    const page = await context.newPage();

    if (clock) {
      await page.clock.install();
    }

    await page.goto(`${origin}/?entry=${encodeURIComponent(detail ? `/scans/${id}` : '/scans/new')}`);

    if (!detail) {
      await expect(page.getByRole('form', { name: 'Параметры скана' })).toBeVisible();
    }

    return page;
  };
  const release = () => {
    state.hold = false;
    for (const done of state.held.splice(0)) {
      done();
    }
  };
  const close = async () => {
    release();
    await context.close();
    await expect.poll(() => state.activeStreams).toBe(0);
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    assert.deepEqual(serverErrors, []);
    safety.fixtures.push({
      port,
      closed: !server.listening,
      activeStreams: state.activeStreams,
      maxStreams: state.maxStreams,
    });
  };

  return { state, open, release, cookie, close, context };
}

const session = (page) => page.evaluate(() => window.releaseRealtime.session());
const consent = (page) => page.getByRole('checkbox', { name: consentName });
const address = (page) => page.getByLabel('Адрес образа в Docker Hub', { exact: true });
const launch = (page) => page.getByRole('button', { name: 'Запустить проверку', exact: true });
async function focus(page) {
  await page.bringToFront();
  // Headless tabs do not reliably emit OS visibility transitions. Enter the installed v5
  // focus manager through its actual window listener; this is controlled focus, not an OS-focus proof.
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
}

async function select(page) {
  await page.getByText('Указать адрес вручную', { exact: true }).click();
  await address(page).fill(target);
  await page.getByRole('button', { name: 'Использовать адрес', exact: true }).click();
  await consent(page).check();
  await expect(launch(page)).toBeEnabled();
}

async function scenario(name, run) {
  const at = Date.now();
  let f;
  try {
    f = await fixture();
    const evidence = await run(f);
    await f.close();
    f = null;
    results.push({ name, status: 'PASS', elapsedMs: Date.now() - at, evidence });
  } catch (error) {
    results.push({
      name,
      status: 'FAIL',
      elapsedMs: Date.now() - at,
      error: String(error.stack ?? error),
      fixtureTrace: f?.state,
    });

    if (f) {
      try {
        await f.close();
      } catch (cleanup) {
        results.at(-1).cleanupError = String(cleanup);
      }
    }
  }
  console.log(`${results.at(-1).status}: ${name}`);
}

try {
  await scenario(
    'R1 long-open 120 simulated minutes: focus freshness, stable intent, closed preflight',
    async ({ state, open }) => {
      const page = await open(false, true);
      await select(page);
      const initial = await session(page);
      const samples = [];
      for (let minute = 15; minute <= 120; minute += 15) {
        await page.clock.fastForward(15 * 60_000);
        const authBefore = state.auth.length,
          eligibilityBefore = state.eligibility.length;
        await focus(page);
        await page.clock.runFor(250);
        await expect.poll(() => state.auth.length).toBeGreaterThan(authBefore);
        await expect.poll(() => state.eligibility.length).toBeGreaterThan(eligibilityBefore);
        await expect(launch(page)).toBeEnabled();
        await expect(consent(page)).toBeChecked();
        await expect(address(page)).toHaveValue(target);
        assert.deepEqual(await session(page), initial);
        assert.equal(state.posts.length, 0);
        assert.ok(state.eligibility.length - eligibilityBefore <= 2, 'bounded focus/preflight reads');
        samples.push({
          simulatedMinute: minute,
          authReads: state.auth.length,
          eligibilityReads: state.eligibility.length,
        });
      }
      state.eligible = false;
      const before = state.eligibility.length;
      await launch(page).click();
      await page.clock.runFor(250);
      await expect.poll(() => state.eligibility.length).toBeGreaterThan(before);
      await expect(consent(page)).not.toBeChecked();
      assert.equal(state.posts.length, 0);

      return {
        samples,
        realTimeSoak: false,
        intervalPollQualification: false,
        closedFreshPreflight: true,
        scanPosts: 0,
      };
    },
  );
  await scenario(
    'R3 two tabs: shared HttpOnly fixture cookie replacement clears consent and target independently',
    async ({ state, open, cookie }) => {
      const a = await open();
      await select(a);
      const b = await open();
      await select(b);
      assert.equal(await a.evaluate(() => document.cookie), '');
      const before = [await session(a), await session(b)];
      await cookie('fixture-bob');
      for (const page of [a, b]) {
        await focus(page);
        await expect.poll(async () => (await session(page)).subject).toBe('fixture-bob');
        await expect(consent(page)).not.toBeChecked();
        await expect(address(page)).toHaveValue('');
      }
      const after = [await session(a), await session(b)];
      assert.ok(after.every((value, index) => value.generation > before[index].generation));
      assert.ok(state.auth.some((read) => read.owner === 'fixture-bob'));
      assert.equal(state.posts.length, 0);

      return { actualPages: 2, sharedHttpOnlyCookie: true, liveAuth: false, before, after, scanPosts: 0 };
    },
  );
  await scenario(
    'R3/R5 pending preflight in tab B: shared cookie expiry in both tabs fences late response',
    async ({ state, open, cookie, release }) => {
      const a = await open();
      const b = await open();
      await select(b);
      state.hold = true;
      await launch(b).click();
      await expect.poll(() => state.held.length).toBe(1);
      await expect(consent(b)).toBeDisabled();
      await cookie(null);
      for (const page of [a, b]) {
        await focus(page);
        await expect.poll(async () => (await session(page)).subject).toBeNull();
        await expect(page.getByText(/Вход не выполнен или сессия истекла/)).toBeVisible();
      }
      release();
      await pause(300);
      assert.equal(state.posts.length, 0);
      await cookie('fixture-alice');
      for (const page of [a, b]) {
        await focus(page);
        await expect(page.getByRole('form', { name: 'Параметры скана' })).toBeVisible();
        await expect(consent(page)).not.toBeChecked();
      }
      assert.equal(state.posts.length, 0);

      return {
        held: true,
        abortedEligibility: state.eligibility.filter((read) => read.aborted).length,
        restoredOwnerNeedsFreshConsent: true,
        scanPosts: 0,
      };
    },
  );
  await scenario(
    'R5 consent is tab-local: target edits and changed-back consent never launch automatically',
    async ({ state, open }) => {
      const a = await open();
      await select(a);
      const b = await open();
      await select(b);
      await consent(a).uncheck();
      await consent(a).check();
      await address(a).fill('registry-1.docker.io/library/alpine:3.21');
      await expect(consent(a)).not.toBeChecked();
      await expect(consent(b)).toBeChecked();
      await expect(address(b)).toHaveValue(target);
      await pause(250);
      assert.equal(state.posts.length, 0);

      return { pages: 2, tabLocalConsent: true, changedBackDidNotSubmit: true, scanPosts: 0 };
    },
  );
  await scenario(
    'R6 real HTTP SSE: split frames, native Last-Event-ID, exclusive fixture replay, disconnect GET fallback',
    async ({ state, open }) => {
      state.streamMode = 'replay';
      const page = await open(true);
      const realtime = page.getByRole('status', { name: 'Состояние realtime' });
      await expect.poll(() => state.streams.length, { timeout: 7000 }).toBeGreaterThanOrEqual(3);
      assert.deepEqual(
        state.streams.slice(0, 3).map((row) => row.lastEventId),
        [null, '101', '102'],
      );
      assert.deepEqual(
        state.streams.slice(0, 2).flatMap((row) => row.sentIds),
        [101, 102],
      );
      assert.ok(state.gets.every((row) => row.state === 'running'));
      await expect(realtime).not.toContainText('Скан завершён');
      await expect(realtime).toContainText('SSE: недоступен', { timeout: 20_000 });
      const before = { gets: state.gets.length, streams: state.streams.length };
      state.scanState = 'cancelled';
      await expect(realtime).toContainText('Скан отменён; realtime остановлен', { timeout: 7000 });
      assert.ok(state.gets.length > before.gets);
      await expect(page.getByText(/число находок в них неизвестно/)).toBeVisible();
      await pause(2300);
      assert.equal(state.streams.length, before.streams);
      assert.equal(state.posts.length, 0);

      return {
        nativeEventSource: true,
        realHttpBytes: true,
        nginx: false,
        serverReplay: 'fixture oracle, not backend ledger',
        streamTrace: state.streams,
        getStates: state.gets.map((row) => row.state),
        unknownNotZero: true,
        scanPosts: 0,
      };
    },
  );
  await scenario(
    'R3/R6 two detail tabs: session expiry closes active HTTP streams and stops private GETs',
    async ({ state, open, cookie }) => {
      const a = await open(true);
      const b = await open(true);
      await expect.poll(() => state.activeStreams).toBe(2);
      await cookie(null);
      for (const page of [a, b]) {
        await focus(page);
        await expect(page.getByText(/Вход не выполнен или сессия истекла/)).toBeVisible();
      }
      await expect.poll(() => state.activeStreams).toBe(0);
      const before = { gets: state.gets.length, streams: state.streams.length };
      await pause(2500);
      assert.equal(state.gets.length, before.gets);
      assert.equal(state.streams.length, before.streams);
      assert.equal(state.posts.length, 0);

      return {
        pages: 2,
        closedStreams: state.streams.filter((row) => row.closed).length,
        noPostExpiryPrivateRequests: true,
        scanPosts: 0,
      };
    },
  );
  await scenario(
    'R6 real HTTP stream cleanup: unmount closes socket and suppresses later reconnect',
    async ({ state, open }) => {
      const page = await open(true);
      await expect.poll(() => state.activeStreams).toBe(1);
      await page.evaluate(() => window.releaseRealtime.dispose());
      await expect.poll(() => state.activeStreams).toBe(0);
      const before = { gets: state.gets.length, streams: state.streams.length };
      await pause(2300);
      assert.equal(state.gets.length, before.gets);
      assert.equal(state.streams.length, before.streams);

      return { activeStreamsAfterDispose: state.activeStreams, noReconnectAfterDispose: true };
    },
  );
} finally {
  await browser.close();
  const sourceAfter = await fingerprint(sourcePaths);
  const changed = sourcePaths.filter((path) => sourceBefore[path] !== sourceAfter[path]);
  const retainedPath =
    'test-results/release-final-20261114/realtime-evidence/2026-11-13T22-36-59.820Z/browser.json';
  const retainedBytes = await readFile(resolve(root, retainedPath));
  const retained = JSON.parse(retainedBytes);
  const retainedMismatch = [];
  for (const [path, expected] of Object.entries(retained.sourceHashes)) {
    if (hash(await readFile(resolve(root, path))) !== expected) {
      retainedMismatch.push(path);
    }
  }
  const result = {
    version: 1,
    command: 'node tests-e2e/release-realtime.mjs',
    startedAt,
    completedAt: new Date().toISOString(),
    node: process.version,
    scope:
      'synthetic local HTTP/browser contract only; no nginx/backend/scanner/auth authority/DB/provider/broker',
    tracker: {
      readCurrentTaskAndFullComments: false,
      updated: false,
      reason: 'Flownix MCP unavailable; retained report31 only',
      done: false,
    },
    focusDriver:
      'bringToFront plus explicit document/window visibilitychange and window focus; not OS-focus qualification',
    safety,
    sourceBefore,
    sourceAfter,
    changed,
    bundleSha256: hash(bundle),
    results,
    reused: {
      path: retainedPath,
      sha256: hash(retainedBytes),
      sourceMismatch: retainedMismatch,
      passedCases: retained.results.filter((row) => row.status === 'PASS').map((row) => row.name),
      caveat:
        'Historical B1 samples have authReads=1: not proof of interval polling. Current harness bytes are not pinned by that receipt.',
    },
  };
  await writeFile(resolve(directory, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(`Evidence: ${relative(root, directory)}/result.json`);

  if (
    results.length !== 7 ||
    results.some((row) => row.status !== 'PASS') ||
    changed.length ||
    safety.unexpected.length ||
    safety.pageErrors.length ||
    safety.fixtureScanPosts ||
    retainedMismatch.length ||
    safety.fixtures.some((row) => !row.closed || row.activeStreams)
  ) {
    console.error(
      JSON.stringify(
        { failures: results.filter((row) => row.status !== 'PASS'), changed, safety, retainedMismatch },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}
