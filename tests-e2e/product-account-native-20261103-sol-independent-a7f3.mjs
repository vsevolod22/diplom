import { chromium, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
const origin = 'http://127.0.0.1:8081';
const folder = `test-results/product-account-native-20261103-sol/${randomUUID()}`;
await mkdir(folder, { recursive: true, mode: 0o700 });
const email = `native-sol-${randomUUID()}@example.invalid`;
const oldPassword = `Old-${randomUUID()}-a!`;
const newPassword = `New-${randomUUID()}-b!`;
const result = { checks: [], requests: {}, responses: {}, blocked: [], screenshots: [], cleanup: false };
let browser,
  stage = 'launch';
const check = async (name, fn) => {
  stage = name;
  try {
    await fn();
    result.checks.push({ name, status: 'PASS' });
  } catch (e) {
    if (name.startsWith('same-owner')) {
      result.checks.push({ name, status: 'FAIL', detail: stage, errorType: e.name });

      return;
    }

    throw e;
  }
};
const allowed = new Set([
  'GET /api/v1/auth/me',
  'GET /api/v1/auth/password-reset/status',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/logout',
  'POST /api/v1/auth/change-password',
  'POST /api/v1/auth/revoke-all',
]);
const contexts = [];
async function context() {
  const c = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    acceptDownloads: false,
  });
  contexts.push(c);
  await c.route('**/*', async (route) => {
    const r = route.request(),
      u = new URL(r.url()),
      key = `${r.method()} ${u.pathname}`;

    if (u.origin !== origin || (u.pathname.startsWith('/api/') ? !allowed.has(key) : r.method() !== 'GET')) {
      result.blocked.push({ method: r.method(), path: u.pathname });

      return route.abort();
    }

    if (u.pathname.startsWith('/api/')) {
      result.requests[key] = (result.requests[key] || 0) + 1;
    }

    await route.continue();
  });
  await c.routeWebSocket('**/*', (s) => s.close());
  c.on('response', (r) => {
    const u = new URL(r.url());

    if (u.pathname.startsWith('/api/')) {
      const k = `${r.request().method()} ${u.pathname} ${r.status()}`;
      result.responses[k] = (result.responses[k] || 0) + 1;
    }
  });
  const p = await c.newPage();
  p.setDefaultTimeout(8000);

  return p;
}

async function go(p, path) {
  await p.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 12000 });
}

async function identity(p) {
  await expect(p.locator('.demo-auth__email')).toHaveText(email);
}

async function gate(p) {
  await expect(p.getByRole('heading', { name: 'Войдите в свой аккаунт', exact: true })).toBeVisible();
  await expect(p.locator('.demo-auth__email')).toHaveCount(0);
  await expect(p.locator('#account-current-password')).toHaveCount(0);

  if ((await p.locator('body').innerText()).includes(email)) {
    throw new Error('private identity visible');
  }
}

async function shot(p, name) {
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
}

async function credentials(p, password, action = 'Войти') {
  await p.locator('#demo-auth-email').fill(email);
  await p.locator('#demo-auth-password').fill(password);
  const response = p.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === `/api/v1/auth/${action === 'Создать аккаунт' ? 'register' : 'login'}` &&
      r.request().method() === 'POST',
  );
  await p.getByRole('button', { name: action, exact: true }).click();

  return (await response).status();
}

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
  const p = await context();
  await check('anonymous account gate', async () => {
    await go(p, '/account');
    await gate(p);
    await shot(p, 'anonymous-gate');
  });
  await check('normal UI unique registration', async () => {
    await go(p, '/register');
    const s = await credentials(p, oldPassword, 'Создать аккаунт');

    if (s !== 201 && s !== 200) {
      throw new Error('registration rejected');
    }

    await go(p, '/account');
    await identity(p);
  });
  for (const width of [375, 1280]) {
    await check(`compact account ${width}`, async () => {
      await p.setViewportSize({ width, height: 900 });
      await expect(p.locator('#account-current-password')).not.toBeVisible();
      await expect(p.locator('#account-revoke-password')).not.toBeVisible();
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
        1,
      );
      await shot(p, `account-${width}`);
    });
  }
  await check('same-owner background real GET draft disclosure focus', async () => {
    await p.locator('#account-password-section').click();
    await p.locator('#account-current-password').fill(oldPassword);
    await p.locator('#account-new-password').fill(newPassword);
    await p.locator('#account-confirm-password').fill(newPassword);
    await p.locator('#account-change-confirmation').check();
    await p.locator('#account-new-password').focus();
    let release;
    let held = false;
    await p.route('**/api/v1/auth/me', async (route) => {
      held = true;
      await new Promise((resolve) => {
        release = resolve;
      });
      await route.continue();
    });
    // Browser focus event drives the application's actual query refetch; no response substitution.
    await p.bringToFront();
    // Wait for the actual account polling GET (30-second application interval).
    stage = 'background GET observed';
    try {
      await expect.poll(() => held, { timeout: 35000 }).toBe(true);
      stage = 'background private gate';
      await expect(p.locator('.demo-auth__email')).toHaveCount(0);
      await shot(p, 'background-private-gate');
    } finally {
      release?.();
      await p.unroute('**/api/v1/auth/me');
    }
    stage = 'background restored draft/focus/confirmation';
    await identity(p);
    await expect(p.locator('#account-new-password')).toHaveValue(newPassword);
    await expect(p.locator('#account-current-password')).toHaveValue(oldPassword);
    await expect(p.locator('#account-confirm-password')).toHaveValue(newPassword);
    await expect(p.locator('#account-new-password')).toBeFocused();
    await expect(p.locator('#account-change-confirmation')).toBeChecked();
    await shot(p, 'background-restored');
  });
  await check('change password UI confirmed', async () => {
    const response = p.waitForResponse((r) => r.url() === origin + '/api/v1/auth/change-password');
    await p.locator('#account-change-submit').click();
    expect((await response).status()).toBe(204);
    await expect(p).toHaveURL(/\/login/);
    await go(p, '/account');
    await gate(p);
  });
  await check('old password rejected once', async () => {
    await go(p, '/login');
    expect(await credentials(p, oldPassword)).toBe(401);
    await expect(p.getByRole('alert')).toBeVisible();
    await shot(p, 'old-password-rejected');
  });
  await check('new password login and explicit logout', async () => {
    expect(await credentials(p, newPassword)).toBe(200);
    await go(p, '/account');
    await identity(p);
    await p.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click();
    await expect(p).toHaveURL(/\/login/);
    await go(p, '/account');
    await gate(p);
    await go(p, '/login');
    expect(await credentials(p, newPassword)).toBe(200);
    await go(p, '/account');
    await identity(p);
  });
  const p2 = await context();
  await check('independent second own context login', async () => {
    await go(p2, '/login');
    expect(await credentials(p2, newPassword)).toBe(200);
    await go(p2, '/account');
    await identity(p2);
  });
  await check('revoke all confirmed UI gates both contexts and reload', async () => {
    await p.locator('#account-revoke-section').click();
    await p.locator('#account-revoke-password').fill(newPassword);
    await p.locator('#account-revoke-confirmation').check();
    const response = p.waitForResponse((r) => r.url() === origin + '/api/v1/auth/revoke-all');
    await p.locator('#account-revoke-submit').click();
    expect((await response).status()).toBe(204);
    await expect(p).toHaveURL(/\/login/);
    await go(p, '/account');
    await gate(p);
    await shot(p, 'revoked-first');
    await p2.bringToFront();
    await expect(p2.getByRole('heading', { name: 'Войдите в свой аккаунт', exact: true })).toBeVisible({
      timeout: 35000,
    });
    await gate(p2);
    await shot(p2, 'revoked-second');
    for (const page of [p, p2]) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await gate(page);
    }
  });
  await check('public reset availability without sending', async () => {
    await go(p, '/forgot-password');
    await expect(p.getByRole('heading', { name: 'Восстановить доступ', exact: true })).toBeVisible();
    await expect(p.getByText(/Восстановление сейчас недоступно/)).toBeVisible();
    await expect(p.locator('#recovery-email')).toBeDisabled();
    await expect(p.getByRole('button', { name: 'Запросить восстановление', exact: true })).toBeDisabled();
    await shot(p, 'reset-unavailable-honest');
  });
} catch {
  result.checks.push({
    name: stage,
    status: 'FAIL',
    detail: 'Assertion or navigation failed; no sensitive error payload recorded.',
  });
  process.exitCode = 1;
} finally {
  if (browser) {
    await browser.close();
    result.cleanup = true;
  }

  await writeFile(`${folder}/summary.json`, JSON.stringify(result, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ folder, ...result }, null, 2));
}
