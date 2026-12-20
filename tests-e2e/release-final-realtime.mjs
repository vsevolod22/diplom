import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { chromium, expect } from '@playwright/test';

// No server, Vite config, dotenv, existing profile, credentials, or provider/scanner client.
assert.equal(process.version, 'v23.11.0', 'Run this qualification with explicit native Node23');
const root = fileURLToPath(new URL('../', import.meta.url));
const requireVite = createRequire(import.meta.resolve('vite'));
const { build } = requireVite('esbuild');
const origin = 'https://release-final-realtime.invalid';
const scanId = '00000000-0000-4000-8000-000000000036';
const scanPath = `/api/v1/browser/scans/${scanId}`;
const target = 'registry-1.docker.io/library/node:22.14.0-alpine3.21';
const startedAt = new Date().toISOString();
const directory = resolve(
  root,
  'test-results/release-final-20261114/realtime-evidence',
  startedAt.replaceAll(':', '-'),
);
await mkdir(directory, { recursive: true });
const compiled = await build({
  absWorkingDir: root,
  entryPoints: ['tests-e2e/release-final-realtime.renderer.tsx'],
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
const sourcePaths = Object.keys(compiled.metafile.inputs)
  .filter((path) => path.startsWith('src/'))
  .sort();
const fingerprint = async (paths) =>
  Object.fromEntries(
    await Promise.all(
      paths.map(async (path) => [
        path,
        createHash('sha256')
          .update(await readFile(resolve(root, path)))
          .digest('hex'),
      ]),
    ),
  );
const sourceBefore = await fingerprint(sourcePaths);
const results = [];
const safety = {
  transport: 'Playwright context.route fulfill/abort only; no listening socket',
  unexpected: [],
  pageErrors: [],
  requests: 0,
  mockedScanPosts: 0,
  providerRequests: 0,
  realNetworkRequests: 0,
};
const browser = await chromium.launch({
  headless: true,
  env: { HOME: homedir(), TMPDIR: tmpdir(), PATH: '/usr/bin:/bin' },
  args: [
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
  ],
});
const contexts = [];
const json = (route, status, body) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
    headers: { 'cache-control': 'no-store' },
  });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function scenario(name, run) {
  const at = performance.now();
  try {
    const evidence = await run();
    results.push({ name, status: 'PASS', elapsedMs: Math.round(performance.now() - at), evidence });
  } catch (error) {
    results.push({
      name,
      status: 'FAIL',
      elapsedMs: Math.round(performance.now() - at),
      error: String(error.stack ?? error),
    });
  }
  console.log(`${results.at(-1).status}: ${name}`);
}

async function fixture({ detail = false } = {}) {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1280, height: 900 },
  });
  contexts.push(context);
  const state = {
    owner: 'realtime-alice',
    authFailure: null,
    eligibilityFailure: null,
    hold: false,
    held: [],
    auth: [],
    eligibility: [],
    posts: [],
    streams: [],
    gets: [],
    scanState: 'running',
    streamMode: 'unavailable',
  };
  context.on('page', (page) => page.on('pageerror', (error) => safety.pageErrors.push(error.message)));
  await context.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    safety.requests++;

    if (url.origin !== origin) {
      safety.unexpected.push({ kind: 'external', origin: url.origin });

      return route.abort('blockedbyclient');
    }

    if (request.resourceType() === 'document' && url.pathname === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Offline realtime qualification</title></head><body><div id="root"></div><script src="/renderer.js"></script></body></html>',
      });
    }

    if (url.pathname === '/renderer.js') {
      return route.fulfill({ contentType: 'application/javascript', body: bundle });
    }

    if (url.pathname === '/favicon.ico') {
      return route.fulfill({ status: 204 });
    }

    if (url.pathname === '/api/v1/auth/me' && request.method() === 'GET') {
      state.auth.push({ owner: state.owner, failure: state.authFailure, page: request.frame().page().url() });

      return json(
        route,
        state.authFailure ?? (state.owner ? 200 : 401),
        state.owner ? { id: state.owner, email: `${state.owner}@example.invalid` } : {},
      );
    }

    if (url.pathname === '/api/v1/browser/scans/images/eligibility' && request.method() === 'POST') {
      const body = request.postDataJSON();
      state.eligibility.push({ owner: state.owner, body, held: state.hold });

      if (state.hold) {
        await new Promise((done) => state.held.push(done));
      }

      if (state.eligibilityFailure) {
        return json(route, state.eligibilityFailure, { errorCode: 'SCANNER_UNAVAILABLE' });
      }

      return json(route, 200, {
        imageReference: body.imageReference,
        eligible: true,
        reason: 'READY',
        eligibility: 'public-hub-profile',
        allowedCheckSets: [['secret'], ['secret', 'sbom', 'vuln', 'config']],
      });
    }

    if (url.pathname === '/api/v1/browser/scans' && request.method() === 'POST') {
      safety.mockedScanPosts++;
      state.posts.push(request.postDataJSON());

      return json(route, 202, { scanId });
    }

    if (detail && url.pathname === `${scanPath}/events` && request.method() === 'GET') {
      const headers = await request.allHeaders();
      const number = state.streams.length;
      state.streams.push({ lastEventId: headers['last-event-id'] ?? null, mode: state.streamMode });

      if (state.streamMode === 'replay' && number < 2) {
        const hint =
          number === 0
            ? { scanId, state: 'completed', percent: null }
            : { scanId: '00000000-0000-4000-8000-000000000099', state: 'completed', percent: null };

        return route.fulfill({
          contentType: 'text/event-stream',
          headers: { 'cache-control': 'no-store' },
          body: `retry: 100\nid: ${11 + number}\nevent: scan\ndata: ${JSON.stringify(hint)}\n\n`,
        });
      }

      return json(route, 503, { errorCode: 'SCANNER_UNAVAILABLE' });
    }

    if (detail && url.pathname === scanPath && request.method() === 'GET') {
      state.gets.push({ state: state.scanState, at: performance.now() });

      return json(route, 200, {
        scanId,
        state: state.scanState,
        checks: ['secret'],
        perCheck: { secret: null },
        result: null,
        digest: `sha256:${'a'.repeat(64)}`,
        platform: 'linux/amd64',
        imageReference: `registry-1.docker.io/library/alpine@sha256:${'a'.repeat(64)}`,
      });
    }

    // Runtime enumeration and optional LLM read models are deliberately unavailable, never forwarded.
    if (
      request.method() === 'GET' &&
      (/^\/api\/v1\/browser\/runtime\//.test(url.pathname) ||
        (detail &&
          url.pathname.startsWith(`${scanPath}/`) &&
          /\/(?:summary|chat|llm)(?:\/|$)/.test(url.pathname)))
    ) {
      return json(route, 503, { errorCode: 'OFFLINE_QUALIFICATION_UNAVAILABLE' });
    }

    safety.unexpected.push({ kind: 'unmatched', method: request.method(), path: url.pathname });

    return route.abort('blockedbyclient');
  });
  const open = async (tag = 'main', controlledClock = false) => {
    const page = await context.newPage();

    // Install before application timers exist so the original auth polling interval is exercised too.
    if (controlledClock) {
      await page.clock.install();
    }

    await page.goto(
      `${origin}/?tab=${tag}&entry=${encodeURIComponent(detail ? `/scans/${scanId}` : '/scans/new')}`,
    );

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

  return { state, open, release, context };
}

async function select(page) {
  await page.getByText('Указать адрес вручную', { exact: true }).click();
  await page.getByLabel('Адрес образа в Docker Hub', { exact: true }).fill(target);
  await page.getByRole('button', { name: 'Использовать адрес', exact: true }).click();
  await page.getByRole('checkbox', { name: /Подтверждаю выбранную цель/ }).check();
  await expect(page.getByRole('button', { name: 'Запустить проверку', exact: true })).toBeEnabled();
}

async function focus(page) {
  // Real document/window events enter the production TanStack + form listeners, not a query-client test override.
  await page.bringToFront();
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
}

async function session(page) {
  return page.evaluate(() => window.releaseFinalRealtime.session());
}

try {
  await scenario(
    'B1 long-open form: 30 simulated minutes, stable owner/focus, fresh submit refusal',
    async () => {
      const { state, open } = await fixture();
      const page = await open('long-open', true);
      assert.equal(state.eligibility.length, 0);
      await select(page);
      const initial = await session(page);
      const samples = [];
      let previousAuthReads = state.auth.length;
      for (let minute = 5; minute <= 30; minute += 5) {
        // fastForward samples interval activity, not a real-time soak or all intermediate 30s polls.
        await page.clock.fastForward(5 * 60_000);
        await pause(30);
        await expect.poll(() => state.auth.length).toBeGreaterThan(previousAuthReads);
        previousAuthReads = state.auth.length;
        await expect(page.getByLabel('Адрес образа в Docker Hub', { exact: true })).toHaveValue(target);
        await expect(page.getByRole('checkbox', { name: /Подтверждаю выбранную цель/ })).toBeChecked();
        assert.deepEqual(await session(page), initial);
        assert.equal(state.posts.length, 0);
        samples.push({
          simulatedMinute: minute,
          authReads: state.auth.length,
          eligibilityReads: state.eligibility.length,
        });
      }
      const authBefore = state.auth.length;
      await focus(page);
      await page.clock.runFor(220);
      await expect.poll(() => state.auth.length).toBeGreaterThan(authBefore);
      await expect(page.getByRole('button', { name: 'Запустить проверку', exact: true })).toBeEnabled();
      state.eligibilityFailure = 503;
      const before = state.eligibility.length;
      await page.getByRole('button', { name: 'Запустить проверку', exact: true }).click();
      await page.clock.runFor(250);
      await expect.poll(() => state.eligibility.length).toBeGreaterThan(before);
      await expect(page.getByRole('form', { name: 'Параметры скана' })).toHaveAttribute('aria-busy', 'false');
      assert.equal(state.posts.length, 0);

      return { simulatedMinutes: 30, realSoak: false, samples, freshPreflight: true, refusedScanPosts: 0 };
    },
  );
  await scenario(
    'B2 two real tabs: owner replacement drops private target/consent in each tab on focus',
    async () => {
      const { state, open } = await fixture();
      const a = await open('a');
      await select(a);
      const beforeA = await session(a);
      const b = await open('b');
      await select(b);
      const beforeB = await session(b);
      state.owner = 'realtime-bob';
      await focus(a);
      await expect.poll(async () => (await session(a)).subject).toBe('realtime-bob');
      await expect(a.getByRole('checkbox', { name: /Подтверждаю выбранную цель/ })).not.toBeChecked();
      await expect(a.getByLabel('Адрес образа в Docker Hub', { exact: true })).toHaveValue('');
      // No instantaneous broadcast contract is claimed for the still-background tab.
      await focus(b);
      await expect.poll(async () => (await session(b)).subject).toBe('realtime-bob');
      await expect(b.getByRole('checkbox', { name: /Подтверждаю выбранную цель/ })).not.toBeChecked();
      await expect(b.getByLabel('Адрес образа в Docker Hub', { exact: true })).toHaveValue('');
      assert.ok(
        (await session(a)).generation > beforeA.generation &&
          (await session(b)).generation > beforeB.generation,
      );
      assert.equal(state.posts.length, 0);

      return { tabs: 2, beforeA, beforeB, afterA: await session(a), afterB: await session(b), scanPosts: 0 };
    },
  );
  await scenario('B3 held fresh submit + expired session in second tab cannot create', async () => {
    const { state, open, release } = await fixture();
    const a = await open('a');
    const b = await open('b');
    await select(b);
    state.hold = true;
    await b.getByRole('button', { name: 'Запустить проверку', exact: true }).click();
    await expect.poll(() => state.held.length).toBe(1);
    state.owner = null;
    await focus(a);
    await expect.poll(async () => (await session(a)).subject).toBeNull();
    await focus(b);
    await expect.poll(async () => (await session(b)).subject).toBeNull();
    release();
    await pause(250);
    await expect(b.getByText(/Вход не выполнен или сессия истекла/)).toBeVisible();
    assert.equal(state.posts.length, 0);

    return { heldPreflight: true, bothTabsExpired: true, scanPosts: 0 };
  });
  await scenario(
    'B4 held submit freezes consent/target; toggling after refusal never auto-submits',
    async () => {
      const { state, open, release } = await fixture();
      const page = await open();
      await select(page);
      state.hold = true;
      await page.getByRole('button', { name: 'Запустить проверку', exact: true }).click();
      await expect.poll(() => state.held.length).toBe(1);
      const consent = page.getByRole('checkbox', { name: /Подтверждаю выбранную цель/ });
      await expect(consent).toBeDisabled();
      await expect(page.getByLabel('Адрес образа в Docker Hub', { exact: true })).toBeDisabled();
      state.eligibilityFailure = 503;
      release();
      await pause(250);
      await expect(page.getByRole('form', { name: 'Параметры скана' })).toHaveAttribute('aria-busy', 'false');
      await consent.uncheck();
      await consent.check();
      await pause(100);
      assert.equal(state.posts.length, 0);

      return {
        heldPreflight: true,
        busyControlsFrozen: true,
        changedBackConsentAfterRefusal: true,
        scanPosts: 0,
      };
    },
  );
  await scenario(
    'B5 native EventSource Last-Event-ID + hint-not-status + disconnect GET fallback',
    async () => {
      const { state, open } = await fixture({ detail: true });
      state.streamMode = 'replay';
      const page = await open();
      await expect.poll(() => state.streams.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
      assert.equal(state.streams[0].lastEventId, null);
      assert.equal(state.streams[1].lastEventId, '11');
      assert.equal(state.streams[2].lastEventId, '12');
      await expect(page.getByRole('status', { name: 'Состояние realtime' })).toContainText('GET');
      assert.ok(state.gets.every((read) => read.state === 'running'));
      await expect(page.getByRole('status', { name: 'Состояние realtime' })).not.toContainText('завершён');
      // Real wall-time 15s rejection window, not accelerated JS or a synthetic EventSource class.
      await expect(page.getByRole('status', { name: 'Состояние realtime' })).toContainText(
        'SSE: недоступен',
        { timeout: 20_000 },
      );
      const beforeGet = state.gets.length,
        beforeStream = state.streams.length;
      state.scanState = 'cancelled';
      await expect(page.getByRole('status', { name: 'Состояние realtime' })).toContainText(
        'Скан отменён; realtime остановлен',
        { timeout: 7000 },
      );
      assert.ok(state.gets.length > beforeGet);
      await expect(page.getByText(/число находок в них неизвестно/)).toBeVisible();
      await pause(2300);
      assert.equal(state.streams.length, beforeStream);
      assert.equal(state.posts.length, 0);

      return {
        nativeEventSource: true,
        streamHeaders: state.streams,
        getStates: state.gets.map((read) => read.state),
        rejectedCompletedHint: true,
        pollingAfter15sWallTime: true,
        terminalFromGet: 'cancelled',
        unknownNotZero: true,
      };
    },
  );
  await scenario(
    'B6 auth refresh failure hides form and manual recovery cannot restore consent',
    async () => {
      const { state, open } = await fixture();
      const page = await open();
      await select(page);
      state.authFailure = 503;
      await focus(page);
      await expect(page.getByRole('alert')).toContainText('Данные скрыты');
      assert.equal((await session(page)).subject, null);
      await expect(page.getByRole('form', { name: 'Параметры скана' })).toHaveCount(0);
      state.authFailure = null;
      await page.getByRole('button', { name: 'Повторить проверку сессии', exact: true }).click();
      await expect(page.getByRole('form', { name: 'Параметры скана' })).toBeVisible();
      await expect(page.getByRole('checkbox', { name: /Подтверждаю выбранную цель/ })).not.toBeChecked();
      assert.equal(state.posts.length, 0);

      return {
        unavailableIsNotLogout: true,
        hiddenUntilRevalidated: true,
        newConsentRequired: true,
        scanPosts: 0,
      };
    },
  );
} finally {
  for (const context of contexts) {
    await context.close();
  }
  await browser.close();
  const sourceAfter = await fingerprint(sourcePaths);
  const sourceUnchanged = JSON.stringify(sourceBefore) === JSON.stringify(sourceAfter);
  const result = {
    version: 1,
    startedAt,
    completedAt: new Date().toISOString(),
    node: process.version,
    browser: 'Chromium bundled with Playwright1.59.1',
    safety,
    sourceUnchanged,
    sourceHashes: sourceAfter,
    bundleSha256: createHash('sha256').update(bundle).digest('hex'),
    results,
  };
  await writeFile(resolve(directory, 'browser.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(`Evidence: ${relative(root, directory)}/browser.json`);

  if (
    results.some((result) => result.status !== 'PASS') ||
    !sourceUnchanged ||
    safety.unexpected.length ||
    safety.pageErrors.length
  ) {
    console.error(
      JSON.stringify(
        { failures: results.filter((result) => result.status === 'FAIL'), safety, sourceUnchanged },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}
