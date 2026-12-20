import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createServer } from 'node:net';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const require = createRequire(import.meta.url);

// Explicit opt-in after coordinator source freeze; no stand lifecycle operations.
if (!process.argv.includes('--source-ready')) {
  throw new Error('Await coordinator source readiness; pass --source-ready only after confirmation');
}

const routes = await readFile('src/app/routes/ScanRoutes.tsx', 'utf8');

if (routes.includes('корimport')) {
  throw new Error('Source blocked: ScanRoutes.tsx contains корimport');
}

const auth = await readFile('src/pages/auth/DemoAuthPage.tsx', 'utf8');

if (auth.includes('className="demo-auth__pending-placeholder"')) {
  throw new Error('Source not ready: account pending placeholder still present');
}

const port = await new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const selected = probe.address().port;
    probe.close(() => resolve(selected));
  });
});

if (port === 8080 || port === 8081) {
  throw new Error('Disallowed candidate port');
}

const origin = `http://127.0.0.1:${port}`;
const folder = `test-results/loading-landing-20261103/candidate-sol-${Date.now()}`;
await mkdir(folder, { recursive: false });
const result = {
  phase: 'candidate-source-not-deployed',
  origin,
  backend: 'http://127.0.0.1:8081',
  observations: [],
  blocked: [],
  errors: [],
};
const vite = spawn(
  process.execPath,
  [
    join(dirname(require.resolve('vite/package.json')), 'bin/vite.js'),
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--strictPort',
  ],
  {
    env: { ...process.env, AUTH_DEV_PROXY_TARGET: 'http://127.0.0.1:8081' },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
let log = '',
  browser;
vite.stdout.on('data', (chunk) => {
  log += chunk;
});
vite.stderr.on('data', (chunk) => {
  log += chunk;
});
const deadline = setTimeout(() => {
  vite.kill('SIGKILL');
  process.exitCode = 1;
  void browser?.close();
}, 150000);
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (vite.exitCode !== null) {
      throw new Error('Owned Vite exited before readiness');
    }

    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(500) });

      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  if (!ready) {
    throw new Error('Owned Vite readiness timeout');
  }

  browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--no-first-run',
      '--proxy-server=http://denied.invalid:1',
      `--proxy-bypass-list=<-loopback>;127.0.0.1:${port}`,
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  for (const [width, height] of [
    [320, 900],
    [375, 900],
    [1280, 900],
    [375, 1200],
  ]) {
    for (const motion of ['reduce', 'no-preference']) {
      for (const kind of ['route', 'account']) {
        const context = await browser.newContext({
          viewport: { width, height },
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
              ? url.pathname.endsWith('/pages/home/HomePage.tsx')
              : url.pathname === '/api/v1/auth/me';

          if (!held && target) {
            held = url.pathname;
            await gate;
          }

          return route.continue();
        });
        const capture = async (state) => {
          if (unsafe) {
            throw new Error('Unexpected authenticated response; screenshots stopped');
          }

          const info = await page.evaluate(() => ({
            overflow: document.documentElement.scrollWidth - innerWidth,
            reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
            text: document.body.innerText.slice(0, 5000),
            skeletons: document.querySelectorAll('[class*="skeleton"],.demo-auth__pending-placeholder')
              .length,
            statuses: [...document.querySelectorAll('[role="status"]')].map((el) => el.textContent),
            animations: document
              .getAnimations()
              .map((a) => ({ playState: a.playState, duration: a.effect?.getComputedTiming().duration })),
            loaderHeight: document.querySelector('.route-loading')?.getBoundingClientRect().height ?? null,
            viewportHeight: innerHeight,
            bottomBackground: getComputedStyle(document.elementFromPoint(innerWidth / 2, innerHeight - 1))
              .backgroundColor,
          }));
          const stem = `${state}-${width}x${height}-${motion}`;
          await page.screenshot({ path: `${folder}/${stem}.png`, fullPage: true });
          await page.screenshot({ path: `${folder}/${stem}-viewport.png`, fullPage: false });
          result.observations.push({
            state,
            width,
            height,
            motion,
            held,
            ...info,
            meResponses: [...meResponses],
            pageerrors: [...pageerrors],
            screenshot: `${folder}/${stem}.png`,
          });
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
            throw new Error('Expected actual request was not held');
          }

          await page.waitForTimeout(150);
          await capture(kind === 'route' ? 'loader' : 'account-me-held');
          release();
          await page
            .locator(kind === 'route' ? '.route-loading' : '.demo-auth__pending')
            .waitFor({ state: 'detached', timeout: 10000 });

          if (kind === 'account' && !meResponses.includes(401)) {
            throw new Error('Expected actual anonymous 401 not observed');
          }

          await page.locator('h1').first().waitFor({ timeout: 8000 });
          await page.waitForTimeout(200);
          await capture(kind === 'route' ? 'landing' : 'account-anonymous');
        } catch (error) {
          result.errors.push({ width, height, motion, kind, message: error.message });
        } finally {
          release();
          await context.close();
        }
      }
    }
  }
} catch (error) {
  result.errors.push({ message: error.message });
} finally {
  await browser?.close();
  vite.kill('SIGTERM');
  await new Promise((resolve) => {
    if (vite.exitCode !== null || vite.signalCode !== null) {
      return resolve();
    }

    const timer = setTimeout(() => {
      vite.kill('SIGKILL');
      resolve();
    }, 2000);
    vite.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  clearTimeout(deadline);
  result.viteStopped = vite.exitCode !== null || vite.signalCode !== null;
  await writeFile(`${folder}/vite.log`, log, { flag: 'wx' });
  await writeFile(`${folder}/evidence.json`, JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(
    JSON.stringify({
      folder,
      observations: result.observations.length,
      errors: result.errors,
      blocked: result.blocked,
      viteStopped: result.viteStopped,
    }),
  );
}

if (result.errors.length) {
  process.exitCode = 1;
}
