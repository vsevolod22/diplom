import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { permitted, ORIGIN, SCAN } from './batch25-browser-readonly.mjs';
import { BROWSER_ARGS } from './public-product-live.mjs';
process.umask(0o077);
const e = {
  native: true,
  screenshots: false,
  requests: 0,
  blocked: 0,
  samples: [],
  account: {},
  filter: {},
  runnerErrors: [],
};
let c, timer;
try {
  c = await chromium.launchPersistentContext('test-results/native-h7v3-sol/browser', {
    headless: true,
    args: [...BROWSER_ARGS],
    serviceWorkers: 'block',
  });
  timer = setTimeout(() => void c.close(), 115000);
  timer.unref();
  await c.route('**/*', (r) =>
    permitted(r.request().url(), r.request().method(), e.requests++)
      ? r.continue()
      : (e.blocked++, r.abort()),
  );
  await c.addInitScript(() => {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('report-preferences:')) {
        try {
          const v = JSON.parse(localStorage.getItem(k));
          v.autoSummary = false;
          delete v.openAiSummaryConsent;
          localStorage.setItem(k, JSON.stringify(v));
        } catch {
          localStorage.removeItem(k);
        }
      }
    }
  });
  for (const p of c.pages()) {
    await p.close();
  }
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(`${ORIGIN}/scans/${SCAN}`, { waitUntil: 'domcontentloaded' });
  for (const delay of process.argv.includes('--account')
    ? []
    : process.argv.includes('--controls')
      ? [18000]
      : [1000, 4000, 10000, 35000]) {
    await p.waitForTimeout(delay);
    e.samples.push(
      await p.evaluate(() => {
        const c = document.querySelector('#scan-report-chat');

        return {
          busy: c?.getAttribute('aria-busy'),
          articles: c?.querySelectorAll('article').length ?? 0,
          failed: c
            ? Array.from(c.querySelectorAll('h5')).filter((n) => /Вопрос.*ошибка/.test(n.textContent)).length
            : 0,
          noAnswer: c
            ? Array.from(c.querySelectorAll('p')).filter((n) => n.textContent === 'Ответ пока не получен.')
                .length
            : 0,
          alerts: c?.querySelectorAll('[role="alert"]').length ?? 0,
          refreshEnabled: c
            ? Array.from(c.querySelectorAll('button')).some(
                (n) => /Обновить историю/.test(n.textContent) && !n.disabled,
              )
            : false,
          selects: Array.from(document.querySelectorAll('select')).map((n) => ({
            id: n.id,
            severityOptions: Array.from(n.options)
              .map((o) => o.value)
              .filter((v) => /^(HIGH|high|CRITICAL|critical|all)$/.test(v)),
          })),
        };
      }),
    );
  }
  for (const d of await p.locator('details').all()) {
    if ((await d.getAttribute('open')) === null && (await d.locator('select').count())) {
      await d.locator(':scope > summary').click();
    }
  }
  const severity = p.locator('select').filter({ has: p.locator('option[value="HIGH"]') });

  if (!process.argv.includes('--account') && (await severity.count())) {
    const before = await severity.first().inputValue();
    await severity.first().selectOption('HIGH');
    await p.waitForTimeout(2000);
    e.filter = { exercised: true, rows: await p.locator('.scan-vuln-row').count() };
    await severity.first().selectOption(before);
  }

  await p.goto(`${ORIGIN}/account`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3000);
  e.account = await p.evaluate(() => ({
    identityVisible: !!document.querySelector('.demo-auth__email'),
    preferences: document.querySelectorAll('details.demo-auth__preferences').length,
    details: document.querySelectorAll('details').length,
    passwordFields: document.querySelectorAll('input[type="password"]').length,
    overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
  }));
  const preferences = p.locator('details.demo-auth__preferences');

  if (await preferences.count()) {
    await preferences.locator(':scope > summary').click();
    e.account.preferencesOpened = (await preferences.getAttribute('open')) !== null;
    e.account.autoSummaryValue = await p
      .locator('#report-preferences-summary')
      .inputValue()
      .catch(() => null);
  }

  await c.storageState({ path: 'tests-e2e/batch25-browser-final-evidence/private-storage.json' });
} catch (error) {
  e.runnerErrors.push(error.name);
} finally {
  clearTimeout(timer);
  await c?.close();
  e.browserClosed = true;
  await writeFile(
    process.argv.includes('--account')
      ? 'tests-e2e/batch25-browser-account-evidence.json'
      : process.argv.includes('--controls')
        ? 'tests-e2e/batch25-browser-controls-evidence.json'
        : 'tests-e2e/batch25-browser-focused-evidence.json',
    JSON.stringify(e, null, 2),
    { mode: 0o600, flag: 'wx' },
  );
  console.log(JSON.stringify(e));
}
