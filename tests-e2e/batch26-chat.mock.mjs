import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tsconfigPaths from 'vite-tsconfig-paths';
import tailwindcss from '@tailwindcss/vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { chatModelSources } from './chat-browser-sources.mjs';
const dir = `tests-e2e/batch26-browser-${randomUUID()}`;
await mkdir(dir, { mode: 0o700 });
const server = await createServer({
  configFile: false,
  envDir: false,
  plugins: [react(), tsconfigPaths(), tailwindcss()],
  server: { host: '127.0.0.1', port: 0, proxy: undefined, hmr: false },
  logLevel: 'error',
});
const sourcePaths = [
  'tests-e2e/chat-browser-sources.mjs',
  ...chatModelSources,
  'src/features/report-chat/ui/ScanChatPanel/ScanChatPanel.tsx',
  'src/features/scans/scan-a1.css',
  'src/pages/scans/scan-detail-a1.css',
];
const sourceHashes = async () =>
  Object.fromEntries(
    await Promise.all(
      sourcePaths.map(async (path) => [
        path,
        createHash('sha256')
          .update(await readFile(path))
          .digest('hex'),
      ]),
    ),
  );
const before = await sourceHashes();
const results = [];
let browser, timer;
try {
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({
    headless: true,
    args: ['--disable-background-networking', '--disable-component-update', '--no-first-run'],
  });
  timer = setTimeout(() => void browser.close(), 100000);
  timer.unref();
  for (const width of [320, 375, 1280]) {
    const c = await browser.newContext({
      viewport: { width, height: 900 },
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    const page = await c.newPage();
    page.setDefaultTimeout(5000);
    let denied = 0;
    const pageErrors = [];
    const pendingRequests = new Set();
    page.on('request', (r) => pendingRequests.add(new URL(r.url()).pathname));
    page.on('requestfinished', (r) => pendingRequests.delete(new URL(r.url()).pathname));
    page.on('requestfailed', (r) => pendingRequests.delete(new URL(r.url()).pathname));
    await page.routeWebSocket('**/*', (socket) => socket.close());
    await c.route('**/*', (route) => {
      const r = route.request(),
        u = new URL(r.url());

      if (u.origin !== origin || r.method() !== 'GET' || u.pathname.startsWith('/api/')) {
        denied++;

        return route.abort();
      }

      return route.continue();
    });
    page.on('pageerror', (e) => pageErrors.push(e.name + ': ' + e.message.slice(0, 200)));
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().startsWith('[vite] failed to connect to websocket.')) {
        pageErrors.push(m.text().slice(0, 300));
      }
    });
    page.on('response', (r) => {
      if (r.status() >= 400) {
        pageErrors.push('HTTP' + r.status() + ' ' + new URL(r.url()).pathname);
      }
    });
    const checks = [];
    const check = async (name, fn) => {
      try {
        await fn();
        checks.push({ name, pass: true });
      } catch (error) {
        checks.push({ name, pass: false, error: error.name });
      }
    };
    try {
      await page.goto(`${origin}/tests-e2e/batch26-chat.renderer.html`, { waitUntil: 'domcontentloaded' });
      const chat = page.getByRole('region', { name: 'Чат по отчёту' });
      const input = page.getByRole('textbox', { name: 'Вопрос чату' });
      const send = page.getByRole('button', { name: 'Отправить вопрос' });
      const refresh = page.getByRole('button', { name: 'Обновить историю' });
      await expect(chat).toHaveAttribute('aria-busy', 'false', { timeout: 20000 });
      await check('responsive-no-document-overflow', async () =>
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(1),
      );
      await check('persisted-failure-not-generic-pending', async () => {
        await expect(chat.locator('article').first()).not.toContainText('Ответ пока не получен.');
      });
      await check('exact-synthetic-source-navigable', async () => {
        await page.getByText('Источники (1)', { exact: true }).click();
        await expect(page.getByText('rule-0000000000000000', { exact: true })).toBeVisible();
        await expect(page.getByText('result-0-secret-1', { exact: true })).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(1);
      });
      await input.fill('Сначала проверим пакет');
      await input.focus();
      await page.evaluate(() => window.batch26.hold());
      // DOM click deliberately preserves composer focus, as a background/read refresh would.
      await refresh.evaluate((el) => el.click());
      await check('stale-history-visible-and-mutations-disabled', async () => {
        await expect(chat).toHaveAttribute('aria-busy', 'true');
        await expect(chat.getByText('Как проверить синтетическую находку?', { exact: true })).toBeVisible();
        await expect(send).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Подготовить повтор вопроса' })).toBeDisabled();
      });
      await check('draft-and-focus-survive-read-refresh', async () => {
        await expect(input).toHaveValue('Сначала проверим пакет');
        await expect(input).toBeFocused();
      });
      await check('read-cancellation-does-not-claim-generation', async () => {
        await expect(chat).not.toContainText('Отмена остановит ожидание, но запрос ещё может завершиться.');
      });
      await page.evaluate(() => window.batch26.resume());
      await expect(chat).toHaveAttribute('aria-busy', 'false');
      await check('after-refresh-history-and-draft-preserved', async () => {
        await expect(chat.getByText('Как проверить синтетическую находку?', { exact: true })).toBeVisible();
        await expect(input).toHaveValue('Сначала проверим пакет');
      });
      await page.screenshot({
        path: `${dir}/synthetic-masked-${width}.png`,
        fullPage: true,
        mask: [page.locator('article'), page.locator('textarea'), page.locator('input')],
      });
      await page.evaluate(() => window.batch26.hold());
      await refresh.click();
      await page.evaluate(() => window.batch26.fail('ACCESS'));
      await expect(chat).toHaveAttribute('aria-busy', 'false');
      await check('access-failure-removes-private-prior-view', async () => {
        await expect(chat.getByText('Как проверить синтетическую находку?', { exact: true })).toHaveCount(0);
        await expect(chat.getByText('Источники (1)', { exact: true })).toHaveCount(0);
        await expect(send).toBeDisabled();
      });
      const counts = await page.evaluate(() => window.batch26.counts());
      expect(counts.posts).toBe(0);
      expect(denied).toBe(0);
      expect(pageErrors).toEqual([]);
      results.push({
        width,
        mode: 'SYNTHETIC_CURRENT_WORKTREE_NOT_NATIVE',
        checks,
        counts,
        denied,
        pageErrors,
      });
    } catch (error) {
      results.push({
        width,
        mode: 'SYNTHETIC_CURRENT_WORKTREE_NOT_NATIVE',
        checks,
        setupFailure: error.name,
        diagnostic: String(error.message).slice(0, 400),
        bodyDiagnostic: (await page.locator('body').innerText()).slice(0, 600),
        pendingRequests: [...pendingRequests],
        urlPath: new URL(page.url()).pathname,
        denied,
        pageErrors,
      });
    } finally {
      await c.close();
    }
  }
} finally {
  clearTimeout(timer);
  await browser?.close();
  await server.close();
  const after = await sourceHashes();
  const sampledSourceStable = JSON.stringify(before) === JSON.stringify(after);
  const pass =
    sampledSourceStable &&
    results.length === 3 &&
    results.every((r) => !r.setupFailure && r.checks.every((c) => c.pass));
  await writeFile(
    `${dir}/aggregate.json`,
    JSON.stringify(
      { pass, browserClosed: true, sampledSourceStable, sourceHashes: { before, after }, results },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ dir, pass, sampledSourceStable, results }));

  if (!pass) {
    process.exitCode = 1;
  }
}
