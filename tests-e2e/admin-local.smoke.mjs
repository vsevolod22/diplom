import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { build, preview } from 'vite';

const host = '127.0.0.1';

const root = fileURLToPath(new URL('../', import.meta.url));
const cases = [
  { name: 'desktop', width: 1440, fontSize: 16 },
  { name: '320 CSS px', width: 320, fontSize: 16 },
  { name: '320 CSS px, 200% text', width: 320, fontSize: 32 },
];

test('standalone admin entry (local Chromium)', { timeout: 45_000 }, async (suite) => {
  const outDir = await mkdtemp(join(tmpdir(), 'diplom-admin-smoke-'));
  let server;
  let browser;
  suite.after(async () => {
    await browser?.close();
    await server?.close();
    await rm(outDir, { recursive: true, force: true });
  });

  const config = {
    root,
    configFile: join(root, 'vite.admin.config.ts'),
    envDir: false,
    envPrefix: [],
    build: { outDir, emptyOutDir: false },
  };
  await build(config);
  server = await preview({ ...config, preview: { host, port: 0, strictPort: true, proxy: {} } });
  const address = server.httpServer.address();
  assert.ok(address && typeof address === 'object' && address.address === host);
  const origin = `http://${host}:${address.port}`;
  const entry = new URL('/admin.html', origin);
  browser = await chromium.launch();

  for (const { name, width, fontSize } of cases) {
    await suite.test(name, async (scenario) => {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: 'block',
      });
      scenario.after(() => context.close());
      const blocked = [];
      await context.routeWebSocket('**/*', (socket) => {
        blocked.push('WebSocket');
        socket.close();
      });
      await context.route('**/*', (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const staticPath = url.pathname === entry.pathname || url.pathname.startsWith('/assets/');
        const staticType = ['document', 'script', 'stylesheet', 'image', 'font'].includes(
          request.resourceType(),
        );

        if (url.origin === origin && request.method() === 'GET' && staticPath && staticType) {
          return route.continue();
        }

        blocked.push(
          `${request.method()} ${request.resourceType()} (${url.origin === origin ? 'local' : 'external'})`,
        );

        return route.abort();
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const cdp = await context.newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: fontSize } });

      const main = page.getByRole('main');
      const heading = main.getByRole('heading', { name: 'Администрирование', level: 1, exact: true });
      assert.equal((await page.goto(entry.href))?.status(), 200);
      await expect(page).toHaveTitle('Диплом — администрирование');
      await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
      await expect(heading).toBeVisible();
      await expect(
        main.getByText('Разделы администратора будут определены позже.', { exact: true }),
      ).toBeVisible();

      assert.equal((await page.reload())?.status(), 200);
      await expect(heading).toBeVisible();
      const theme = page.getByRole('button', { name: /Включить (светлую|тёмную) тему/ });
      await page.keyboard.press('Tab');
      await expect(theme).toBeFocused();
      const initial = await page.locator('html').getAttribute('data-theme');
      await page.keyboard.press('Enter');
      await expect(page.locator('html')).toHaveAttribute('data-theme', initial === 'dark' ? 'light' : 'dark');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'BODY');
      assert.equal(page.url(), entry.href);
      assert.deepEqual(blocked, [], 'admin must load static loopback assets only');
      assert.deepEqual(errors, [], 'admin must render without browser exceptions');

      const layout = await main.evaluate((element) => ({
        viewport: window.innerWidth,
        fontSize: getComputedStyle(document.documentElement).fontSize,
        documentWidth: document.documentElement.scrollWidth,
        textOverflow: [...element.children].filter((child) => child.scrollWidth > child.clientWidth).length,
      }));
      scenario.diagnostic(JSON.stringify(layout));
      assert.equal(layout.viewport, width);
      assert.equal(layout.fontSize, `${fontSize}px`);
      assert.equal(layout.documentWidth, width, 'the page must not scroll horizontally');
      assert.equal(layout.textOverflow, 0, 'heading and body text must fit their columns');
    });
  }
});
