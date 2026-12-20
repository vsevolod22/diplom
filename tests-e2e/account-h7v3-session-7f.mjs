import { chromium, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const origin = 'http://127.0.0.1:8081';
const folder = `test-results/account-h7v3-session-7f-${randomUUID()}`;
await mkdir(folder, { recursive: true, mode: 0o700 });
const { email, newPassword } = JSON.parse(
  await readFile(
    'test-results/account-h7v3-native-39a52bed-aa51-482b-84f5-78fe374e3912/credentials.json',
    'utf8',
  ),
);
const result = {
  persistence: 'NOT_TESTABLE_NO_SAVED_BROWSER_SESSION',
  checks: [],
  requests: {},
  responses: {},
  blocked: 0,
  cleanup: false,
};
const persist = () =>
  writeFileSync(`${folder}/summary.json`, JSON.stringify(result, null, 2), { mode: 0o600 });
let browser,
  stage = 'launch';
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
    serviceWorkers: 'block',
  });
  await context.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      key = `${req.method()} ${u.pathname}`;

    if (
      u.origin !== origin ||
      (u.pathname.startsWith('/api/')
        ? !['GET /api/v1/auth/me', 'POST /api/v1/auth/login'].includes(key)
        : req.method() !== 'GET')
    ) {
      result.blocked++;
      persist();

      return route.abort();
    }

    if (u.pathname.startsWith('/api/')) {
      if (
        Object.values(result.requests).reduce((a, b) => a + b, 0) >= 6 ||
        (req.method() === 'POST' && result.requests[key])
      ) {
        result.blocked++;
        persist();

        return route.abort();
      }

      result.requests[key] = (result.requests[key] ?? 0) + 1;
      persist();
    }

    await route.continue();
  });
  await context.routeWebSocket('**/*', (socket) => socket.close());
  context.on('response', (r) => {
    const u = new URL(r.url());

    if (u.pathname.startsWith('/api/')) {
      const key = `${r.request().method()} ${u.pathname} ${r.status()}`;
      result.responses[key] = (result.responses[key] ?? 0) + 1;
      persist();
    }
  });
  const p = await context.newPage();
  p.setDefaultTimeout(10000);
  stage = 'fresh context anonymous private gate, NOT persistence failure';
  await p.goto(`${origin}/account`, { waitUntil: 'domcontentloaded', timeout: 12000 });
  await expect(p.getByRole('heading', { name: 'Войдите в свой аккаунт', exact: true })).toBeVisible();
  await expect(p.locator('.demo-auth__email')).toHaveCount(0);
  await expect(p.locator('#account-current-password')).toHaveCount(0);
  result.checks.push(stage);
  persist();
  stage = 'explicit fresh login existing account, NOT restart persistence proof';
  await p.goto(`${origin}/login`, { waitUntil: 'domcontentloaded', timeout: 12000 });
  await p.locator('#demo-auth-email').fill(email);
  await p.locator('#demo-auth-password').fill(newPassword);
  const response = p.waitForResponse(
    (r) => r.url() === `${origin}/api/v1/auth/login` && r.request().method() === 'POST',
  );
  await p.getByRole('button', { name: 'Войти', exact: true }).click();
  expect((await response).status()).toBe(200);
  await p.goto(`${origin}/account`, { waitUntil: 'domcontentloaded', timeout: 12000 });
  await expect(p.locator('.demo-auth__email')).toHaveText(email);
  result.checks.push(stage);
  persist();
  stage = 'postlogin account reload identity';
  await p.reload({ waitUntil: 'domcontentloaded', timeout: 12000 });
  await expect(p.locator('.demo-auth__email')).toHaveText(email);
  result.checks.push(stage);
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
