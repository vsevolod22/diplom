import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const origin = 'http://127.0.0.1:8081';
const folder = 'test-results/loading-landing-20261103/baseline-sol';
const result = { phase: 'baseline-deployed', origin, observations: [], blocked: [], errors: [] };
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: [
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--no-first-run',
    '--proxy-server=http://denied.invalid:1',
    '--proxy-bypass-list=<-loopback>;127.0.0.1:8081',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ],
});
try {
  for (const width of [375, 1280, 320]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let held = null;
    let unexpectedAuth = false;
    const page = await context.newPage();
    const pageerrors = [];
    page.on('pageerror', (error) => pageerrors.push(error.message));
    page.on('response', (response) => {
      if (new URL(response.url()).pathname === '/api/v1/auth/me' && response.status() === 200) {
        unexpectedAuth = true;
      }
    });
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

      if (
        !held &&
        /(?:HomePage[^/]*\.js|\/pages\/home\/HomePage\.tsx)(?:\?|$)/.test(url.pathname + url.search)
      ) {
        held = url.pathname;
        await gate;
      }

      return route.continue();
    });
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForFunction(
        () => document.querySelector('[role="status"]') && document.body.innerText.includes('Загружа'),
        { timeout: 8000 },
      );

      if (!held) {
        throw new Error('No actual HomePage lazy request held');
      }

      const capture = async (name) => {
        if (unexpectedAuth) {
          throw new Error('Unexpected authenticated response; stop screenshots');
        }

        const info = await page.evaluate(() => ({
          title: document.title,
          text: document.body.innerText.slice(0, 4500),
          overflow: document.documentElement.scrollWidth - innerWidth,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          statuses: [...document.querySelectorAll('[role="status"]')].map((el) => el.textContent),
          skeletons: document.querySelectorAll('[class*="skeleton"]').length,
          animations: document
            .getAnimations()
            .map((a) => ({ playState: a.playState, duration: a.effect?.getComputedTiming().duration })),
          mainCount: document.querySelectorAll('main').length,
        }));
        const screenshot = `${folder}/${name}-${width}-reduce.png`;
        await page.screenshot({ path: screenshot, fullPage: true });
        result.observations.push({
          name,
          width,
          heldChunk: held,
          ...info,
          pageerrors: [...pageerrors],
          screenshot,
        });
      };
      await capture('loader');
      release();
      await page.waitForFunction(() => !document.querySelector('.route-loading'), { timeout: 12000 });
      await page.locator('h1').first().waitFor({ timeout: 10000 });
      await page.waitForTimeout(700);
      await capture('landing');
    } catch (error) {
      result.errors.push({ width, message: error.message });
    } finally {
      release();
      await context.close();
    }
  }
} finally {
  await browser.close();
  await writeFile(`${folder}/evidence.json`, JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(JSON.stringify(result, null, 2));
}

if (result.errors.length) {
  process.exitCode = 1;
}
