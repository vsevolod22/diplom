import { chromium, expect } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const origin = 'http://127.0.0.1:8081';
const folder = `test-results/account-h7v3-postdeploy-065-${randomUUID()}`;
await mkdir(folder, { recursive: true, mode: 0o700 });
const { email, newPassword } = JSON.parse(
  await readFile(
    'test-results/account-h7v3-native-39a52bed-aa51-482b-84f5-78fe374e3912/credentials.json',
    'utf8',
  ),
);
const draft = `Draft-${randomUUID()}-a!`;
const result = { checks: [], requests: {}, responses: {}, blocked: 0, cleanup: false, screenshots: [] };
const persist = () =>
  writeFileSync(`${folder}/summary.json`, JSON.stringify(result, null, 2), { mode: 0o600 });
let browser,
  stage = 'launch',
  hold;
const check = async (name, fn) => {
  stage = name;
  await fn();
  result.checks.push(name);
  persist();
};
const identity = (p) => expect(p.locator('.demo-auth__email')).toHaveText(email);
const shot = async (p, name) => {
  const path = `${folder}/${name}.png`;
  await p.screenshot({
    path,
    fullPage: true,
    mask: [
      p.locator('.demo-auth__email'),
      p.locator('input[type="email"]'),
      p.locator('input[type="password"]'),
    ],
  });
  result.screenshots.push(path);
  persist();
};
try {
  browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--no-first-run',
      '--proxy-server=http://native-denied.invalid:1',
      '--proxy-bypass-list=<-loopback>;127.0.0.1:8081',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await context.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      key = `${req.method()} ${url.pathname}`;
    const api = url.pathname.startsWith('/api/');

    if (
      url.origin !== origin ||
      (api ? !['GET /api/v1/auth/me', 'POST /api/v1/auth/login'].includes(key) : req.method() !== 'GET')
    ) {
      result.blocked++;
      persist();

      return route.abort();
    }

    if (api) {
      if (
        Object.values(result.requests).reduce((sum, count) => sum + count, 0) >= 10 ||
        (result.requests[key] ?? 0) >= (req.method() === 'POST' ? 1 : 9)
      ) {
        result.blocked++;
        persist();

        return route.abort();
      }

      result.requests[key] = (result.requests[key] ?? 0) + 1;
      persist();
    }

    if (hold && key === 'GET /api/v1/auth/me') {
      const current = hold;
      hold = null;
      current.held = true;
      try {
        await current.released;
        await route.continue();
      } catch {
        result.routeFailure = true;
        persist();
      } finally {
        current.done();
      }

      return;
    }

    await route.continue();
  });
  await context.routeWebSocket('**/*', (socket) => socket.close());
  context.on('response', (response) => {
    const u = new URL(response.url());

    if (u.pathname.startsWith('/api/')) {
      const key = `${response.request().method()} ${u.pathname} ${response.status()}`;
      result.responses[key] = (result.responses[key] ?? 0) + 1;
      persist();
    }
  });
  const p = await context.newPage();
  p.setDefaultTimeout(15000);
  await check('existing own account login200', async () => {
    await p.goto(`${origin}/login`, { waitUntil: 'domcontentloaded', timeout: 12000 });
    await p.locator('#demo-auth-email').fill(email);
    await p.locator('#demo-auth-password').fill(newPassword);
    const response = p.waitForResponse(
      (r) => r.url() === `${origin}/api/v1/auth/login` && r.request().method() === 'POST',
    );
    await p.getByRole('button', { name: 'Войти', exact: true }).click();
    expect((await response).status()).toBe(200);
    await p.goto(`${origin}/account`, { waitUntil: 'domcontentloaded', timeout: 12000 });
    await identity(p);
  });
  await check(
    'real session GET private gate then draft focus disclosure and confirmation reset',
    async () => {
      await p.locator('#account-password-section').click();
      await p.locator('#account-current-password').fill(newPassword);
      await p.locator('#account-new-password').fill(draft);
      await p.locator('#account-confirm-password').fill(draft);
      await p.locator('#account-change-confirmation').check();
      await expect(p.locator('#account-change-confirmation')).toBeChecked();
      await p.locator('#account-new-password').focus();
      let release, done;
      const current = {
        held: false,
        released: new Promise((resolve) => {
          release = resolve;
        }),
        finished: new Promise((resolve) => {
          done = resolve;
        }),
        done: () => done(),
      };
      hold = current;
      try {
        await expect.poll(() => current.held, { timeout: 35000 }).toBe(true);
        await expect(p.locator('.demo-auth__email')).toHaveCount(0);
        await shot(p, 'private-held');
      } finally {
        hold = null;
        release();

        if (current.held) {
          await current.finished;
        }
      }
      await identity(p);
      await expect(p.locator('#account-current-password')).toHaveValue(newPassword);
      await expect(p.locator('#account-new-password')).toHaveValue(draft);
      await expect(p.locator('#account-confirm-password')).toHaveValue(draft);
      await expect(p.locator('#account-password-section').locator('..')).toHaveAttribute('open', '');
      await expect(p.locator('#account-new-password')).toBeFocused();
      await expect(p.locator('#account-change-confirmation')).not.toBeChecked();
      await shot(p, 'restored-draft-focus-unchecked');
    },
  );
} catch {
  result.failure = stage;
  process.exitCode = 1;
} finally {
  if (browser) {
    await browser.close();
    result.cleanup = true;
  }

  persist();
  console.log(JSON.stringify({ folder, ...result }, null, 2));
}
