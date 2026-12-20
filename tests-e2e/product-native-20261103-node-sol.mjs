import { chromium } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { writeFile, readFile, access } from 'node:fs/promises';
import { BROWSER_ARGS } from './public-product-live.mjs';
const origin = 'http://127.0.0.1:8081',
  dir = 'test-results/product-native-20261103-node-sol',
  scans = '/api/v1/browser/scans';
const target =
  'registry-1.docker.io/library/node@sha256:abe13b25e07ccaedcc8797120c37781f0462a0f0682105cf2d8b8d6f99070d55';
process.umask(0o077);
const resume = process.argv.includes('--resume');
let state = {
    native: true,
    syntheticResponses: false,
    registration: 0,
    launches: 0,
    aiPosts: 0,
    events: 0,
    pageErrors: 0,
    blocked: 0,
    observations: [],
  },
  phase = 'start',
  browser;

if (resume) {
  state = JSON.parse(await readFile(`${dir}/evidence.json`, 'utf8'));
} else {
  try {
    await access(`${dir}/private.json`);
    throw Error('EXISTING_ATTEMPT_USE_RESUME');
  } catch (e) {
    if (e.code !== 'ENOENT') {
      throw e;
    }
  }
}

const owner = resume
  ? JSON.parse(await readFile(`${dir}/private.json`, 'utf8'))
  : {
      email: `native-node-${randomBytes(12).toString('hex')}@example.invalid`,
      password: randomBytes(32).toString('base64url'),
    };
const save = () => writeFile(`${dir}/evidence.json`, JSON.stringify(state, null, 2), { mode: 0o600 });
try {
  await writeFile(`${dir}/private.json`, JSON.stringify(owner), { mode: 0o600 });
  browser = await chromium.launch({ headless: true, args: [...BROWSER_ARGS] });
  const timer = setTimeout(() => void browser.close(), 240000);
  timer.unref();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    ...(resume ? { storageState: `${dir}/session.json` } : {}),
  });
  await context.route('**/*', async (route) => {
    const r = route.request(),
      u = new URL(r.url()),
      m = r.method();
    let ok = u.origin === origin;

    if (
      ok &&
      m === 'GET' &&
      u.pathname.startsWith(scans + '/') &&
      !u.pathname.startsWith(scans + '/images')
    ) {
      ok = !!state.scanId && u.pathname.startsWith(`${scans}/${state.scanId}`);
    }

    if (ok && m !== 'GET') {
      ok = false;

      if (m === 'POST' && u.pathname === '/api/v1/auth/register' && !resume && state.registration === 0) {
        state.registration++;
        ok = true;
      }

      if (m === 'POST' && u.pathname === scans + '/images/eligibility') {
        ok = true;
      }

      if (
        m === 'POST' &&
        u.pathname === scans &&
        !resume &&
        state.launches === 0 &&
        r.postDataJSON().imageReference === target
      ) {
        state.launches++;
        await save();
        ok = true;
      }
    }

    if (!ok) {
      state.blocked++;

      return route.abort();
    }

    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', () => state.pageErrors++);
  page.on('response', (r) => {
    if (new URL(r.url()).pathname.endsWith('/events')) {
      state.events++;
    }
  });

  if (!resume) {
    phase = 'registration-ui';
    await page.goto(origin + '/register');
    await page.getByLabel('Email', { exact: true }).fill(owner.email);
    await page.getByLabel('Пароль', { exact: true }).fill(owner.password);
    const registered = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/v1/auth/register' && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
    state.registrationStatus = (await registered).status();
    await page.waitForURL((u) => u.pathname !== '/register');
    await context.storageState({ path: `${dir}/session.json` });
    phase = 'preset-ui';
    await page.goto(origin + '/scans/new');
    const group = page.getByRole('group', { name: 'Быстрый выбор · старые версии' });
    await group.getByRole('button').first().click();
    const selected = page.getByRole('status').filter({ hasText: 'Выбранный адрес' });
    await selected.waitFor();

    if (!(await selected.innerText()).includes(target)) {
      throw Error('PRESET_TARGET_MISMATCH');
    }

    for (const check of ['secret', 'sbom', 'vuln', 'config']) {
      await page.locator(`input[name="checks"][value="${check}"]`).check();
    }
    await page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }).check();
    const launch = page.getByRole('button', { name: 'Запустить проверку', exact: true });
    await launch.waitFor();
    phase = 'launch-ui';
    const receipt = page.waitForResponse(
      (r) => new URL(r.url()).pathname === scans && r.request().method() === 'POST',
      { timeout: 90000 },
    );
    await launch.click();
    const response = await receipt;
    state.launchStatus = response.status();
    const body = await response.json();

    if (!/^[a-f0-9-]{36}$/.test(body.scanId ?? '')) {
      throw Error('NO_SCAN_ID_NO_RETRY');
    }

    state.scanId = body.scanId;
    await save();
  }

  if (!state.scanId) {
    throw Error('NO_SCAN_ID_NO_RETRY');
  }

  phase = 'progress';
  await page.goto(`${origin}/scans/${state.scanId}`);
  async function read(suffix = '') {
    return page.evaluate(async (p) => {
      const r = await fetch(p, { signal: AbortSignal.timeout(15000) });

      if (!r.ok) {
        throw Error('HTTP');
      }

      return r.json();
    }, `${scans}/${state.scanId}${suffix}`);
  }

  const end = Date.now() + 140000;
  while (Date.now() < end) {
    const v = await read();
    const sample = { state: v.state, progress: v.progress ?? null };

    if (JSON.stringify(state.observations.at(-1)) !== JSON.stringify(sample)) {
      state.observations.push(sample);
      await save();
    }

    if (['completed', 'partial', 'failed', 'cancelled'].includes(v.state)) {
      state.finalState = v.state;
      state.outcomes = Object.fromEntries(
        Object.entries(v.perCheck ?? {}).map(([k, x]) => [k, x?.outcome ?? null]),
      );
      break;
    }

    if (!state.progressReload) {
      await page.reload();
      state.progressReload = true;
    }

    await page.waitForTimeout(5000);
  }

  if (state.finalState) {
    phase = 'report';
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      await page.locator('.scan-report-overview').waitFor();
      await page.waitForTimeout(1500);
      // Mask account identity and secret finding surfaces; no raw scanner payload is saved.
      await page.screenshot({
        path: `${dir}/report-${width}.png`,
        fullPage: false,
        mask: [
          page.locator('input'),
          page.getByText(owner.email, { exact: false }),
          page.locator('.scan-secret-row'),
        ],
      });
      state[`report${width}`] = await page.locator('.scan-report-overview').evaluate((el) => ({
        text: el.innerText,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
    }
    const vuln = await read('/vuln?view=report-v1&limit=5&sort=severity:desc');
    state.vulnShape = Object.keys(vuln);
    state.vulnCounts = Object.fromEntries(
      Object.entries(vuln).filter(
        ([k, v]) =>
          typeof v === 'number' ||
          (/count|total|summary/i.test(k) && typeof v === 'object' && !Array.isArray(v)),
      ),
    );
    state.dla3Visible = await page.getByText(/DLA[- ]?3\b/).count();
    state.aiUi = {
      buttons: await page.getByRole('button').allTextContents(),
      consentLabels: await page.locator('label').allTextContents(),
    };
  }

  state.phase = state.finalState ? 'report-ready-ai-not-authorized' : 'scan-running-use-resume';
  await context.storageState({ path: `${dir}/session.json` });
  clearTimeout(timer);
} catch (e) {
  state.phase = phase;
  state.error =
    e.message === 'PRESET_TARGET_MISMATCH'
      ? e.message
      : e.name === 'TimeoutError'
        ? 'UI_TIMEOUT'
        : 'BOUNDED_RUNNER_FAILURE';
} finally {
  await browser?.close();
  await save();
  console.log(JSON.stringify(state));
}
