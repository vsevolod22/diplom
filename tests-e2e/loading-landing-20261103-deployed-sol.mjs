import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const origin = 'http://127.0.0.1:8081';
const folder = `test-results/loading-landing-20261103/deployed-sol-${Date.now()}`;
await mkdir(folder, { recursive: false });
const result = {
  phase: 'actual-deployed',
  origin,
  observedAt: new Date().toISOString(),
  observations: [],
  errors: [],
  blocked: [],
};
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
const deadline = setTimeout(() => {
  process.exitCode = 1;
  void browser.close();
}, 100000);
try {
  for (const width of [375, 1280, 320]) {
    for (const motion of ['reduce', 'no-preference']) {
      for (const kind of ['route', 'account']) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: motion,
          serviceWorkers: 'block',
          acceptDownloads: false,
        });
        let release,
          held = null,
          unsafe = false;
        const gate = new Promise((resolve) => {
          release = resolve;
        });
        const page = await context.newPage(),
          pageerrors = [],
          meResponses = [];
        page.on('pageerror', (error) => pageerrors.push(error.message));
        page.on('response', (response) => {
          if (new URL(response.url()).pathname === '/api/v1/auth/me') {
            meResponses.push(response.status());

            if (response.status() === 200) {
              unsafe = true;
            }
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

          const target =
            kind === 'route'
              ? /^\/assets\/HomePage-[^/]+\.js$/.test(url.pathname)
              : url.pathname === '/api/v1/auth/me';

          if (!held && target) {
            held = url.pathname;
            await gate;
          }

          return route.continue();
        });
        const capture = async (state) => {
          if (unsafe) {
            throw new Error('Unexpected authenticated response; stop screenshots');
          }

          const info = await page.evaluate(() => ({
            overflow: document.documentElement.scrollWidth - innerWidth,
            skeletons: document.querySelectorAll('[class*="skeleton"],.demo-auth__pending-placeholder')
              .length,
            scanmark: !!document.querySelector('.route-loading__mark svg'),
            statuses: [...document.querySelectorAll('[role="status"]')].map((el) => el.textContent.trim()),
            animations: document.getAnimations().length,
            reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
            loaderHeight: document.querySelector('.route-loading')?.getBoundingClientRect().height ?? null,
            text: document.body.innerText.slice(0, 1800),
          }));
          const stem = `${state}-${width}x900-${motion}`;
          await page.screenshot({ path: `${folder}/${stem}.png`, fullPage: true });
          await page.screenshot({ path: `${folder}/${stem}-viewport.png`, fullPage: false });
          result.observations.push({
            state,
            width,
            motion,
            held,
            ...info,
            pageerrors: [...pageerrors],
            meResponses: [...meResponses],
            screenshot: `${folder}/${stem}.png`,
          });

          if (info.overflow || info.skeletons || pageerrors.length) {
            throw new Error(
              `Acceptance failed ${state}: overflow=${info.overflow}, skeletons=${info.skeletons}, pageerrors=${pageerrors.length}`,
            );
          }

          if (motion === 'reduce' && info.animations) {
            throw new Error(`Reduced-motion animations present: ${info.animations}`);
          }

          if (state === 'loader' && (!info.scanmark || !info.statuses.length)) {
            throw new Error('Loader scanmark/status missing');
          }

          if (state === 'account-me-held' && !info.statuses.length) {
            throw new Error('Account pending status missing');
          }
        };
        try {
          await page.goto(origin + (kind === 'route' ? '/' : '/account'), {
            waitUntil: 'domcontentloaded',
            timeout: 12000,
          });
          await page
            .locator(kind === 'route' ? '.route-loading' : '.demo-auth__pending')
            .waitFor({ timeout: 8000 });

          if (!held) {
            throw new Error('Actual target request not held');
          }

          await capture(kind === 'route' ? 'loader' : 'account-me-held');
          release();
          await page
            .locator(kind === 'route' ? '.route-loading' : '.demo-auth__pending')
            .waitFor({ state: 'detached', timeout: 10000 });

          if (kind === 'account' && !meResponses.includes(401)) {
            throw new Error('Actual anonymous 401 not observed');
          }

          await page.locator('h1').first().waitFor({ timeout: 8000 });
          await page.waitForTimeout(200);
          await capture(kind === 'route' ? 'landing' : 'account-anonymous');
        } catch (error) {
          result.errors.push({ width, motion, kind, message: error.message });
        } finally {
          release();
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
  clearTimeout(deadline);
  result.browserClosed = true;
  await writeFile(`${folder}/evidence.json`, JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(
    JSON.stringify(
      {
        folder,
        count: result.observations.length,
        chunks: [...new Set(result.observations.filter((o) => o.state === 'loader').map((o) => o.held))],
        errors: result.errors,
        blocked: result.blocked,
        summary: result.observations.map(
          ({
            state,
            width,
            motion,
            overflow,
            skeletons,
            scanmark,
            statuses,
            animations,
            pageerrors,
            meResponses,
          }) => ({
            state,
            width,
            motion,
            overflow,
            skeletons,
            scanmark,
            statuses,
            animations,
            pageerrors,
            meResponses,
          }),
        ),
      },
      null,
      2,
    ),
  );
}

if (result.errors.length) {
  process.exitCode = 1;
}
