// Read-only postflight for the existing public8081 deployment. No login or provider calls.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = 'http://127.0.0.1:8081';
const folder = join(
  root,
  'test-results/scan-polish-20261117/restored-root-web',
  `postflight-${new Date().toISOString().replace(/[:.]/g, '-')}`,
);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const result = {
  mode: 'Anonymous production-build postflight; GET-only, no auth-state reads, no live-provider acceptance',
  checks: [],
  requests: [],
  denied: [],
  pageErrors: [],
  screenshots: [],
  limitations: [
    'Authenticated report states and scan motion were verified synthetically before deployment, not by this anonymous live postflight.',
  ],
};
let browser;
async function check(name, action) {
  const entry = { name, passed: false };
  result.checks.push(entry);
  try {
    entry.evidence = await action();
    entry.passed = true;
  } catch (error) {
    entry.error =
      error instanceof assert.AssertionError
        ? String(error.message).slice(0, 1000)
        : 'POSTFLIGHT_CHECK_FAILED';
  }
}

async function get(path) {
  assert(path.startsWith('/') && !path.startsWith('//'));
  const response = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(10000) });

  return { status: response.status, bytes: Buffer.from(await response.arrayBuffer()) };
}

await mkdir(folder, { recursive: true });
const timeout = setTimeout(() => {
  void browser?.close();
}, 150000);
try {
  const html = await readFile(join(root, 'dist/index.html'));
  await check('deployed-index-exact-build', async () => {
    const response = await get('/');
    assert.equal(response.status, 200);
    assert.equal(hash(response.bytes), hash(html));

    return { status: response.status, sha256: hash(response.bytes) };
  });
  const assets = new Set(
    [...html.toString().matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map((match) => match[1]),
  );
  const names = await readdir(join(root, 'dist/assets'));
  const detailAssets = names.filter((name) => /^ScanDetailPage-[A-Za-z0-9_-]+\.(?:css|js)$/.test(name));
  assert.equal(detailAssets.length, 2);
  for (const name of detailAssets) {
    assets.add(`/assets/${name}`);
  }
  for (const path of assets) {
    await check(`asset:${path}`, async () => {
      const expected = await readFile(join(root, 'dist', path.slice(1)));
      const response = await get(path);
      assert.equal(response.status, 200);
      assert.equal(hash(response.bytes), hash(expected));

      if (/ScanDetailPage-.*\.css$/.test(path)) {
        for (const token of [
          'scan-summary-panel',
          'summary-state-enter',
          'scan-journey-enter',
          'prefers-reduced-motion',
        ]) {
          assert(response.bytes.includes(token));
        }
      }

      if (/ScanDetailPage-.*\.js$/.test(path)) {
        assert(response.bytes.includes('scan-summary-panel__identity'));
      }

      return { sha256: hash(response.bytes), bytes: response.bytes.length };
    });
  }
  for (const path of [
    '/api/v1/auth/me',
    '/api/v1/browser/scans/00000000-0000-0000-0000-000000000000/llm/readiness',
  ]) {
    await check(`anonymous-fence:${path}`, async () => {
      const response = await get(path);
      assert.equal(response.status, 401);

      return { status: response.status };
    });
  }
  browser = await chromium.launch({
    headless: true,
    timeout: 20000,
    args: ['--disable-background-networking', '--disable-component-update', '--no-proxy-server'],
  });
  result.browser = browser.version();
  for (const width of [320, 375, 1280]) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      await check(`browser-login:${width}:${reducedMotion}`, async () => {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion,
          serviceWorkers: 'block',
        });
        try {
          await context.routeWebSocket('**/*', (socket) => socket.close());
          await context.route('**/*', (route) => {
            const request = route.request(),
              url = new URL(request.url());
            const allowed =
              url.origin === origin &&
              request.method() === 'GET' &&
              (!url.pathname.startsWith('/api/') || url.pathname.startsWith('/api/v1/auth/'));
            result.requests.push({
              method: request.method(),
              path: url.origin === origin ? url.pathname : 'external',
            });

            if (allowed) {
              return route.continue();
            }

            result.denied.push({
              method: request.method(),
              path: url.origin === origin ? url.pathname : 'external',
            });

            return route.abort();
          });
          const page = await context.newPage();
          page.setDefaultTimeout(10000);
          page.on('pageerror', () => result.pageErrors.push({ width, reducedMotion }));
          await page.goto(`${origin}/login`, { waitUntil: 'networkidle', timeout: 20000 });
          await expect(page.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible();
          const email = page.locator('input[type="email"]');
          await expect(email).toBeVisible();
          await email.focus();
          await expect(email).toBeFocused();
          const geometry = await page.evaluate(() => ({
            width: innerWidth,
            scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
            reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
          }));
          assert(geometry.scrollWidth <= width + 1);
          assert.equal(geometry.reduced, reducedMotion === 'reduce');
          const path = join(folder, `login-${width}-${reducedMotion}.png`);
          await page.screenshot({ path, animations: 'disabled', timeout: 10000 });
          result.screenshots.push(path.slice(root.length + 1));

          return { geometry, keyboardFocus: true, authenticated: false };
        } finally {
          await context.close();
        }
      });
    }
  }
  assert.equal(result.denied.length, 0);
  assert.equal(result.pageErrors.length, 0);
  assert(result.requests.every((request) => request.method === 'GET'));
} catch {
  result.fatal = 'POSTFLIGHT_FAILED';
} finally {
  clearTimeout(timeout);
  await browser?.close();
  result.passed =
    !result.fatal &&
    result.checks.length === 15 &&
    result.checks.every((check) => check.passed) &&
    result.denied.length === 0 &&
    result.pageErrors.length === 0;
  await writeFile(join(folder, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify(
      {
        folder: folder.slice(root.length + 1),
        passed: result.passed,
        checks: result.checks.length,
        failed: result.checks.filter((check) => !check.passed),
        denied: result.denied.length,
        pageErrors: result.pageErrors.length,
        posts: result.requests.filter((request) => request.method === 'POST').length,
        fatal: result.fatal,
      },
      null,
      2,
    ),
  );
  process.exitCode = result.passed ? 0 : 1;
}
