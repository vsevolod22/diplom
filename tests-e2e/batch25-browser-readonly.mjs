import { chromium } from '@playwright/test';
import { mkdir, writeFile, chmod } from 'node:fs/promises';
import { BROWSER_ARGS } from './public-product-live.mjs';
import { pathToFileURL } from 'node:url';
export const ORIGIN = 'http://127.0.0.1:8081';
export const SCAN = '305a55de-6d94-4af6-a653-2bd117e1ec85';
export function permitted(url, method, count) {
  const u = new URL(url);

  if (u.origin !== ORIGIN || method !== 'GET' || count >= 500) {
    return false;
  }

  if (!u.pathname.startsWith('/api/')) {
    return true;
  }

  return (
    u.pathname === `/api/v1/browser/scans/${SCAN}` ||
    u.pathname.startsWith(`/api/v1/browser/scans/${SCAN}/`) ||
    ['/api/v1/auth/me', '/api/v1/browser/scans', '/api/v1/auth/session'].includes(u.pathname)
  );
}
export async function run() {
  process.umask(0o077);
  const dir = process.argv.includes('--final')
    ? 'tests-e2e/batch25-browser-final-evidence'
    : process.argv.includes('--followup')
      ? 'tests-e2e/batch25-browser-followup-evidence'
      : 'tests-e2e/batch25-browser-evidence';
  await mkdir(dir, { mode: 0o700 });
  const e = {
    native: true,
    synthetic: false,
    screenshots: false,
    requests: 0,
    denied: 0,
    nonGetBlocked: 0,
    apiStatus: {},
    observations: {},
    runnerErrors: [],
  };
  let context, timer;
  try {
    context = await chromium.launchPersistentContext('test-results/native-h7v3-sol/browser', {
      headless: true,
      args: [...BROWSER_ARGS],
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 900 },
    });
    timer = setTimeout(() => void context.close(), 150000);
    timer.unref();
    await context.route('**/*', async (route) => {
      const r = route.request();

      if (!permitted(r.url(), r.method(), e.requests++)) {
        e.denied++;

        if (r.method() !== 'GET') {
          e.nonGetBlocked++;
        }

        return route.abort();
      }

      return route.continue();
    });
    await context.addInitScript(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('report-preferences:')) {
          try {
            const v = JSON.parse(localStorage.getItem(key));
            v.autoSummary = false;
            delete v.openAiSummaryConsent;
            localStorage.setItem(key, JSON.stringify(v));
          } catch {
            localStorage.removeItem(key);
          }
        }
      }
    });
    for (const p of context.pages()) {
      await p.close();
    }
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('response', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/')) {
        e.apiStatus[r.status()] = (e.apiStatus[r.status()] ?? 0) + 1;
      }
    });
    const attempt = async (name, fn) => {
      try {
        e.observations[name] = await fn();
      } catch (error) {
        e.runnerErrors.push({ step: name, type: error.name });
      }
    };
    await page.goto(`${ORIGIN}/scans/${SCAN}`, { waitUntil: 'domcontentloaded' });
    await page.locator('.scan-report-overview').waitFor();
    await page
      .waitForFunction(
        () => document.querySelector('#scan-report-chat')?.getAttribute('aria-busy') === 'false',
        {},
        { timeout: 45000 },
      )
      .catch(() => {});
    for (const width of [375, 1280]) {
      await attempt(`report${width}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(1800);

        return page.evaluate(() => ({
          overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
          overview: !!document.querySelector('.scan-report-overview'),
          rows: document.querySelectorAll('.scan-vuln-row').length,
          chat: !!document.querySelector('#scan-report-chat'),
          busy: document.querySelector('#scan-report-chat')?.getAttribute('aria-busy'),
          alerts: document.querySelectorAll('[role="alert"]').length,
          autoSummaryOff: Object.keys(localStorage)
            .filter((k) => k.startsWith('report-preferences:'))
            .every((k) => JSON.parse(localStorage.getItem(k)).autoSummary === false),
        }));
      });
    }
    await attempt('savedMetadata', () =>
      page.evaluate(async (scan) => {
        const out = {};
        for (const suffix of ['/llm/history', '/llm/summary']) {
          const r = await fetch(`/api/v1/browser/scans/${scan}${suffix}`, {
            signal: AbortSignal.timeout(12000),
          });
          const v = await r.json();
          out[suffix] = suffix.endsWith('history')
            ? {
                status: r.status,
                turns: Array.isArray(v.turns) ? v.turns.length : null,
                failed: v.turns?.filter((t) => t.state === 'failed').length ?? null,
                pending: !!v.pending,
              }
            : { status: r.status, present: r.ok && !!v };
        }

        return out;
      }, SCAN),
    );
    await attempt('filter', async () => {
      const severity = page.getByLabel(/Критичность|Серьёзность|Уровень/).first();
      const options = await severity.locator('option').evaluateAll((els) => els.map((el) => el.value));
      const selected = options.find((v) => /^(HIGH|high|CRITICAL|critical)$/.test(v));

      if (!selected) {
        return { exercised: false };
      }

      await severity.selectOption(selected);
      await page.waitForTimeout(2000);
      const rows = await page.locator('.scan-vuln-row').count();
      await severity.selectOption(options[0]);
      await page.waitForTimeout(2000);

      return { exercised: true, rows, restored: true };
    });
    await attempt('controls', async () => {
      // Only finite labels of report controls, never report/answer text.
      return {
        pageSizes: await page.getByLabel(/Строк на странице/).count(),
        next: await page.getByRole('button', { name: 'Далее · Уязвимости · сверху', exact: true }).count(),
        severity: await page.getByLabel(/Критичность|Серьёзность|Уровень/).count(),
      };
    });
    await attempt('pagination', async () => {
      const controls = page.getByLabel(/Строк на странице/);
      for (let i = 0; i < (await controls.count()); i++) {
        const c = controls.nth(i);
        const parents = c.locator('xpath=ancestor::details');
        for (let j = 0; j < (await parents.count()); j++) {
          if ((await parents.nth(j).getAttribute('open')) === null) {
            await parents.nth(j).locator(':scope > summary').click();
          }
        }
      }
      const next = page.getByRole('button', { name: 'Далее · Уязвимости · сверху', exact: true });
      const before = await page.locator('.scan-vuln-row').count();
      const firstBefore = await page.locator('.scan-vuln-row').first().textContent();

      if (!(await next.count()) || !(await next.isEnabled())) {
        return { before, nextEnabled: false };
      }

      const reply = page.waitForResponse(
        (r) => new URL(r.url()).pathname.endsWith(`/${SCAN}/vuln`) && r.status() === 200,
      );
      await next.click();
      const v = await (await reply).json();

      return {
        before,
        after: await page.locator('.scan-vuln-row').count(),
        offset: v.page?.offset ?? null,
        firstRowChanged: firstBefore !== (await page.locator('.scan-vuln-row').first().textContent()),
        nextEnabled: true,
      };
    });
    await attempt('chatDraft', async () => {
      const input = page.locator('#scan-report-chat textarea').first();
      await input.fill('Проверка черновика без отправки');
      await input.focus();
      const focused = await input.evaluate((el) => el === document.activeElement);
      const refresh = page.getByRole('button', { name: /Обновить историю/ });

      if (await refresh.count()) {
        await refresh.first().click();
        await page.waitForTimeout(1800);
      }

      return {
        focused,
        refreshControl: await refresh.count(),
        preservedAfterRead: (await input.inputValue()) === 'Проверка черновика без отправки',
        busy: await page.locator('#scan-report-chat').getAttribute('aria-busy'),
      };
    });
    await attempt('reload', async () => {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.scan-report-overview').waitFor();
      await page.waitForTimeout(1800);

      return {
        overview: true,
        busy: await page.locator('#scan-report-chat').getAttribute('aria-busy'),
        draftCleared: (await page.locator('#scan-report-chat textarea').first().inputValue()) === '',
      };
    });
    await attempt('accountDisclosure', async () => {
      await page.goto(`${ORIGIN}/account`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1800);

      return {
        accountRoute: new URL(page.url()).pathname === '/account',
        passwordInputs: await page.locator('input[type="password"]').count(),
        securityDisclosureControls: await page
          .getByRole('button', { name: /Сменить пароль|Изменить пароль|Безопасность|Настройки отч/ })
          .count(),
        providerDisclosure: await page.getByLabel('Условия OpenAI', { exact: true }).count(),
        horizontalOverflow: await page.evaluate(() =>
          Math.max(0, document.documentElement.scrollWidth - innerWidth),
        ),
      };
    });
    await attempt('historyVisibility', async () => {
      await page.goto(`${ORIGIN}/scans/${SCAN}`, { waitUntil: 'domcontentloaded' });
      await page
        .waitForFunction(
          () => document.querySelector('#scan-report-chat')?.getAttribute('aria-busy') === 'false',
          {},
          { timeout: 45000 },
        )
        .catch(() => {});

      return page.evaluate(() => {
        const c = document.querySelector('#scan-report-chat');

        return {
          busy: c?.getAttribute('aria-busy'),
          failedArticles: c
            ? Array.from(c.querySelectorAll('article')).filter((a) =>
                /ошибка/.test(a.querySelector('h5')?.textContent ?? ''),
              ).length
            : 0,
          articles: c?.querySelectorAll('article').length ?? 0,
          retryControls: c
            ? Array.from(c.querySelectorAll('button')).filter((b) => /Подготовить повтор/.test(b.textContent))
                .length
            : 0,
          genericNoAnswer: c
            ? Array.from(c.querySelectorAll('p')).filter((p) => p.textContent === 'Ответ пока не получен.')
                .length
            : 0,
          actionableError: c
            ? /Обновите историю|Попробуйте|оператор/.test(
                c.querySelector('[role="alert"]')?.textContent ?? '',
              )
            : false,
        };
      });
    });
    await context.storageState({ path: `${dir}/private-storage.json` });
    await chmod(`${dir}/private-storage.json`, 0o600);
    e.privateStorageRetained = true;
  } catch (error) {
    e.runnerErrors.push({ step: 'setup_or_report', type: error.name });
  } finally {
    clearTimeout(timer);
    await context?.close();
    e.browserClosed = true;
    await writeFile(`${dir}/aggregate.json`, JSON.stringify(e, null, 2), { mode: 0o600, flag: 'wx' });
    console.log(JSON.stringify(e));
  }

  return e;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run();
}
