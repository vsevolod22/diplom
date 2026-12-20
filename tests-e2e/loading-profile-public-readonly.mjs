import { chromium } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
const origin = 'http://127.0.0.1:8081',
  run = randomUUID(),
  folder = `tests-e2e/test-results/public-loading-profile-${run}`;
const result = {
  mode: 'actual-anonymous-readonly-not-authenticated-journey',
  run,
  pages: [],
  http: {},
  blocked: [],
  pageErrors: 0,
  screenshots: [],
  browserClosed: false,
};
let browser;
try {
  await mkdir(folder, { recursive: false });
  browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--no-first-run',
      '--proxy-server=http://public-product-denied.invalid:1',
      '--proxy-bypass-list=<-loopback>;127.0.0.1:8081',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  for (const width of [375, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    let unexpectedPrivate = false,
      lastMe;
    await context.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());

      if (
        url.origin !== origin ||
        request.method() !== 'GET' ||
        (url.pathname.startsWith('/api/') && url.pathname !== '/api/v1/auth/me')
      ) {
        result.blocked.push({ method: request.method(), path: url.pathname });

        return route.abort();
      }

      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', () => result.pageErrors++);
    page.on('response', (response) => {
      const url = new URL(response.url());

      if (url.pathname.startsWith('/api/')) {
        const key = `GET ${url.pathname} ${response.status()}`;
        result.http[key] = (result.http[key] ?? 0) + 1;

        if (url.pathname === '/api/v1/auth/me') {
          lastMe = response.status();

          if (lastMe === 200) {
            unexpectedPrivate = true;
          }
        }
      }
    });
    for (const [name, path] of [
      ['landing', '/'],
      ['demo-report', '/demo/scans/partial-demo'],
      ['profile', '/account'],
      ['login', '/login'],
    ]) {
      let stage = 'navigate';
      try {
        const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 10000 });
        stage = 'content';
        await page.locator('main').first().waitFor();
        await page.waitForTimeout(450);

        if (unexpectedPrivate) {
          result.pages.push({ width, name, result: 'STOP_UNEXPECTED_AUTH200', screenshot: false });
          break;
        }

        const info = await page.evaluate(() => {
          const visible = (element) => {
            const r = element.getBoundingClientRect(),
              s = getComputedStyle(element);

            return (
              r.width > 0 &&
              r.height > 0 &&
              s.visibility !== 'hidden' &&
              s.display !== 'none' &&
              !element.closest('details:not([open]) :not(summary)')
            );
          };
          const texts = (selector) =>
            [...document.querySelectorAll(selector)]
              .filter(visible)
              .map((element) => element.textContent.trim().replace(/\s+/g, ' ').slice(0, 220));

          return {
            title: document.title,
            overflow: document.documentElement.scrollWidth - innerWidth,
            headings: texts('h1,h2,h3'),
            alerts: texts('[role="alert"]'),
            statuses: texts('[role="status"]'),
            busy: texts('[aria-busy="true"]'),
            mainCount: document.querySelectorAll('main').length,
            formCount: document.querySelectorAll('form').length,
            viewportText: document.body.innerText.slice(0, 2200),
          };
        });
        const screenshot = `${folder}/${name}-${width}.png`;
        const safe = (name !== 'profile' && name !== 'login') || lastMe === 401;

        if (safe) {
          await page.screenshot({ path: screenshot, fullPage: false });
          result.screenshots.push(screenshot);
        }

        result.pages.push({
          width,
          name,
          status: response?.status() ?? null,
          ...info,
          screenshot: safe ? screenshot : null,
        });
      } catch (error) {
        result.pages.push({ width, name, result: 'FAIL', stage, errorClass: error.name });
      }
    }
    await context.close();
  }
} finally {
  await browser?.close();
  result.browserClosed = true;
  const evidence = `tests-e2e/public-loading-profile-${run}.md`;
  await writeFile(
    evidence,
    '# Actual anonymous public read-only inspection\n\nNo accounts/credentials/POST/scans/providers. Fresh context per viewport, API allowlist GET /auth/me only. Public/demo or confirmed-anonymous screenshots only. Loading timing, authenticated profile and private reports not qualified.\n\n```json\n' +
      JSON.stringify(result, null, 2) +
      '\n```\n',
    { flag: 'wx' },
  );
  console.log(JSON.stringify({ evidence, ...result }));
}
