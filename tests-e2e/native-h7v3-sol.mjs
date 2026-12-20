import { chromium } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { BROWSER_ARGS } from './public-product-live.mjs';
const origin = 'http://127.0.0.1:8081',
  dir = 'test-results/native-h7v3-sol',
  base = '/api/v1/browser/scans';
const target =
  'registry-1.docker.io/library/node@sha256:abe13b25e07ccaedcc8797120c37781f0462a0f0682105cf2d8b8d6f99070d55';
process.umask(0o077);
await mkdir(dir, { recursive: true, mode: 0o700 });
await chmod(dir, 0o700);
let state;
try {
  state = JSON.parse(await readFile(`${dir}/evidence.json`, 'utf8'));
} catch (e) {
  if (e.code !== 'ENOENT') {
    throw e;
  }

  state = {
    native: true,
    synthetic: false,
    requests: 0,
    maxRequests: 1800,
    statusCounts: {},
    registrationPosts: 0,
    scanPosts: 0,
    aiPosts: 0,
    denied: 0,
    pageErrors: 0,
    observations: [],
    phase: 'fresh',
  };
}
let owner;
try {
  owner = JSON.parse(await readFile(`${dir}/private.json`, 'utf8'));
} catch (e) {
  if (e.code !== 'ENOENT') {
    throw e;
  }

  owner = {
    email: `h7v3-${randomBytes(14).toString('hex')}@example.invalid`,
    password: randomBytes(32).toString('base64url'),
  };
  await writeFile(`${dir}/private.json`, JSON.stringify(owner), { mode: 0o600, flag: 'wx' });
}
const save = () => writeFile(`${dir}/evidence.json`, JSON.stringify(state, null, 2), { mode: 0o600 });
let context, timer;
const finite = (v, allowed) => (allowed.includes(v) ? v : null);
try {
  await save();
  context = await chromium.launchPersistentContext(`${dir}/browser`, {
    headless: true,
    args: [...BROWSER_ARGS],
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  timer = setTimeout(() => void context.close(), 225000);
  timer.unref();
  await context.route('**/*', async (route) => {
    const r = route.request(),
      u = new URL(r.url()),
      m = r.method();

    if (u.pathname.startsWith('/api/')) {
      state.apiCounts ??= {};
      const label = m + ' ' + u.pathname.replace(/[a-f0-9]{8}-[a-f0-9-]{27,}/g, ':id');
      state.apiCounts[label] = (state.apiCounts[label] ?? 0) + 1;
    }

    let ok = u.origin === origin && ++state.requests <= state.maxRequests;

    if (ok && m === 'GET' && u.pathname.startsWith(base + '/') && !u.pathname.startsWith(base + '/images')) {
      ok = !!state.scanId && u.pathname.startsWith(`${base}/${state.scanId}`);
    }

    if (ok && m !== 'GET') {
      ok = false;

      if (
        m === 'POST' &&
        u.pathname === '/api/v1/auth/register' &&
        state.registrationPosts === 0 &&
        state.scanPosts === 0
      ) {
        state.registrationPosts++;
        ok = true;
      }

      if (m === 'POST' && u.pathname === base + '/images/eligibility') {
        ok = true;
      }

      if (
        m === 'POST' &&
        u.pathname === base &&
        state.scanPosts === 0 &&
        r.postDataJSON().imageReference === target
      ) {
        state.scanPosts++;
        await save();
        ok = true;
      }
    }

    if (!ok) {
      state.denied++;
      await save();

      return route.abort();
    }

    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', () => state.pageErrors++);
  page.on('response', async (r) => {
    const k = String(r.status());
    state.statusCounts[k] = (state.statusCounts[k] ?? 0) + 1;
    const p = new URL(r.url()).pathname;

    if (p === base + '/images/eligibility') {
      try {
        const v = await r.json();
        state.eligibility = {
          status: r.status(),
          eligible: v.eligible === true,
          reason: finite(v.reason, ['READY', 'UNSUPPORTED_SCAN', 'SCANNER_UNAVAILABLE', 'DB_UNAVAILABLE']),
          failureCategory:
            typeof v.failureDetail?.category === 'string' && /^[a-z_-]{1,60}$/i.test(v.failureDetail.category)
              ? v.failureDetail.category
              : null,
        };
        await save();
      } catch {}
    }
  });
  const get = async (suffix) =>
    page.evaluate(async (path) => {
      const r = await fetch(path, { signal: AbortSignal.timeout(12000) });

      if (!r.ok) {
        throw Error('READ_HTTP_' + r.status());
      }

      return r.json();
    }, `${base}/${state.scanId}${suffix}`);

  if (state.registrationPosts === 0) {
    state.phase = 'registration';
    await page.goto(origin + '/register');
    await page.getByLabel('Email', { exact: true }).fill(owner.email);
    await page.getByLabel('Пароль', { exact: true }).fill(owner.password);
    const receipt = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/v1/auth/register' && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
    state.registrationStatus = (await receipt).status();
    await page.waitForURL((u) => u.pathname !== '/register');
    await save();
  }

  if (state.scanPosts === 0) {
    state.phase = 'scan-form';
    await page.goto(origin + '/scans/new');
    await page
      .getByRole('group', { name: 'Быстрый выбор · старые версии', exact: true })
      .getByRole('button')
      .first()
      .click();
    assert.ok(
      (await page.getByRole('status').filter({ hasText: 'Выбранный адрес' }).innerText()).includes(target),
      'PRESET_TARGET_MISMATCH',
    );
    for (const check of ['secret', 'sbom', 'vuln', 'config']) {
      await page.locator(`input[name="checks"][value="${check}"]`).check();
    }
    await page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }).check();
    const launch = page.getByRole('button', { name: 'Запустить проверку', exact: true });
    await launch.waitFor();
    state.phase = 'launch';
    await save();
    await page.waitForTimeout(15000);
    state.form = {
      submitEnabled: await launch.isEnabled(),
      confirmed: await page
        .getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ })
        .isChecked(),
    };
    await save();

    if (!state.form.submitEnabled) {
      state.form.path = new URL(page.url()).pathname;
      state.form.loginPrompt = await page.getByRole('link', { name: /войдите|Войти/ }).count();
      await page.screenshot({
        path: `${dir}/form-masked.png`,
        mask: [page.locator('input'), page.getByText(owner.email, { exact: false })],
      });
      throw Error('FORM_NOT_READY');
    }

    const receipt = page
      .waitForResponse((r) => new URL(r.url()).pathname === base && r.request().method() === 'POST', {
        timeout: 60000,
      })
      .catch(() => null);
    await launch.click();
    const response = await receipt;
    assert.ok(response);
    state.launchStatus = response.status();
    const body = await response.json();
    assert.match(body.scanId ?? '', /^[a-f0-9-]{36}$/);
    state.scanId = body.scanId;
    await save();
  }

  assert.ok(state.scanId, 'NO_SCAN_ID_NO_RETRY');
  state.phase = 'progress';
  await page.goto(`${origin}/scans/${state.scanId}`);
  const deadline = Date.now() + 145000;
  while (Date.now() < deadline) {
    const v = await get('');
    const sample = {
      state: finite(v.state, ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled']),
      outcomes: Object.fromEntries(
        ['secret', 'sbom', 'vuln', 'config'].map((k) => [
          k,
          finite(v.perCheck?.[k]?.outcome, ['checked', 'failed', 'unsupported', 'skipped', 'not_authorized']),
        ]),
      ),
    };

    if (JSON.stringify(state.observations.at(-1)) !== JSON.stringify(sample)) {
      state.observations.push(sample);
      await save();
    }

    if (['completed', 'partial', 'failed', 'cancelled'].includes(v.state)) {
      state.finalState = v.state;
      state.outcomes = sample.outcomes;
      state.findingCounts = Object.fromEntries(
        ['secret', 'sbom', 'vuln', 'config'].map((k) => [
          k,
          Number.isSafeInteger(v.perCheck?.[k]?.findingCount) ? v.perCheck[k].findingCount : null,
        ]),
      );
      break;
    }

    if (!state.progressReload) {
      await page.reload();
      state.progressReload = true;
      await save();
    }

    await page.waitForTimeout(5000);
  }

  if (state.finalState) {
    state.phase = 'report';
    await page.locator('.scan-report-overview').waitFor();
    for (const width of state.report1280 ? [] : [375, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      await page.locator('.scan-report-overview').waitFor();
      await page.waitForTimeout(1200);
      state[`report${width}`] = {
        overviewVisible: await page.locator('.scan-report-overview').isVisible(),
        overflow: await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        vulnRows: await page.locator('.scan-vuln-row').count(),
      };
    }
    let cursor = null,
      seen = new Set(),
      counts = { CVE: 0, TEMP: 0, DLA: 0, other: 0 },
      pages = 0;

    if (!state.vuln?.complete) {
      do {
        const q = new URLSearchParams({
          view: 'report-v1',
          limit: '50',
          sort: 'severity:desc',
          ...(cursor ? { cursor } : {}),
        });
        const report = await get('/vuln?' + q);
        pages++;
        for (const f of report.findings ?? []) {
          const id = f.cveId ?? f.vulnerabilityId ?? '';

          if (seen.has(f.findingId)) {
            continue;
          }

          seen.add(f.findingId);

          if (/^CVE-/.test(id)) {
            counts.CVE++;
          } else if (/^TEMP-/.test(id)) {
            counts.TEMP++;
          } else if (/^DLA-/.test(id)) {
            counts.DLA++;
          } else {
            counts.other++;
          }
        }
        cursor = report.nextCursor ?? null;
        state.vuln = { pages, unique: seen.size, counts, complete: cursor === null };
        await save();
      } while (cursor && pages < 12);
    }

    const selects = page.getByLabel(/Строк на странице/);
    state.paginationControls = await selects.count();

    if (!state.uiNextPage && (await selects.count())) {
      for (let i = 0; i < (await selects.count()); i++) {
        const label = await selects.nth(i).getAttribute('aria-label');

        if (label?.toLowerCase().includes('уязвим')) {
          await selects.nth(i).selectOption('5');
          await page.waitForTimeout(800);
          break;
        }
      }
      const next = page.getByRole('button', { name: /Далее.*уязвим.*сверху/i });

      if ((await next.count()) && (await next.first().isEnabled())) {
        await next.first().click();
        await page.waitForTimeout(800);
        state.uiNextPage = true;
      }
    }

    if (!state.dlaUiChecked) {
      state.phase = 'dla-ui';
      const region = page;
      state.controlLabels = await page.locator('select').evaluateAll((els) =>
        els.map((e) =>
          (
            (e.getAttribute('aria-label') ?? '') +
            ' ' +
            (e.getAttribute('aria-labelledby') ?? '')
              .split(' ')
              .map((id) => document.getElementById(id)?.innerText ?? '')
              .join(' ') +
            ' ' +
            Array.from(e.labels ?? [])
              .map((l) => l.innerText)
              .join(' ')
          ).slice(0, 160),
        ),
      );
      await save();
      state.pagerControlNames = await page.getByLabel(/Строк на странице/).evaluateAll((els) =>
        els.map((e) => ({
          tag: e.tagName,
          label: e.getAttribute('aria-label'),
          text: e.textContent?.slice(0, 80),
        })),
      );
      await save();
      const controls = page.getByLabel(/Строк на странице/);
      for (let i = 0; i < (await controls.count()); i++) {
        const c = controls.nth(i);
        const details = c.locator('xpath=ancestor::details');
        for (let j = 0; j < (await details.count()); j++) {
          const d = details.nth(j);

          if ((await d.getAttribute('open')) === null) {
            await d.locator(':scope > summary').click();
          }
        }
        await c.selectOption('50');
      }
      const offsets = [];
      let dlaVisible = 0;
      for (let i = 0; i < 9; i++) {
        await page.waitForTimeout(800);
        dlaVisible = await region
          .locator('.scan-vuln-row')
          .evaluateAll((rows) => rows.filter((r) => /DLA-/.test(r.innerText)).length);

        if (dlaVisible) {
          break;
        }

        const next = region.getByRole('button', { name: 'Далее · Уязвимости · сверху', exact: true });

        if (!(await next.isEnabled())) {
          break;
        }

        const response = page
          .waitForResponse(
            (r) => new URL(r.url()).pathname === `${base}/${state.scanId}/vuln` && r.status() === 200,
            { timeout: 15000 },
          )
          .catch(() => null);
        await next.click();
        const r = await response;

        if (!r) {
          break;
        }

        const v = await r.json();
        offsets.push(v.page?.offset ?? null);
      }
      state.dlaUi = { visibleRows: dlaVisible, pageOffsets: offsets };
      state.dlaUiChecked = true;
      for (const width of [375, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.locator('.scan-report-overview').screenshot({ path: `${dir}/overview-${width}.png` });
      }
    }

    state.phase = 'readiness';
    const rr = await page.evaluate(async (p) => {
      const r = await fetch(p, { signal: AbortSignal.timeout(12000) });
      let value = {};
      try {
        value = JSON.parse(await r.text());
      } catch {}

      return { status: r.status, value };
    }, `${base}/${state.scanId}/llm/readiness`);
    state.readinessStatus = rr.status;
    const readiness = rr.value;
    state.readiness = {
      status: finite(readiness.status, ['setup-required', 'locally-configured']),
      localReady: typeof readiness.localReady === 'boolean' ? readiness.localReady : null,
      blockers: Array.isArray(readiness.blockers)
        ? readiness.blockers.filter((x) => /^[a-z-]{1,80}$/.test(x))
        : [],
      provider: readiness.provider?.name === 'OpenAI' ? 'OpenAI' : null,
      model: readiness.provider?.model === 'gpt-5.4-mini-2026-03-17' ? readiness.provider.model : null,
      generationVerified:
        typeof readiness.generationVerified === 'boolean' ? readiness.generationVerified : null,
      requiresConsent: typeof readiness.requiresConsent === 'boolean' ? readiness.requiresConsent : null,
      accounting: finite(readiness.accounting, ['configured', 'unavailable']),
      history: finite(readiness.history, ['available', 'unavailable']),
      quota: finite(readiness.quota, ['available', 'unavailable']),
    };
    state.readiness.errorCode =
      typeof readiness.errorCode === 'string' && /^[A-Z0-9_]{1,80}$/.test(readiness.errorCode)
        ? readiness.errorCode
        : null;
    state.phase = 'consent-ui';
    state.consentUi = {
      openAiDisclosureCount: await page.getByLabel('Условия OpenAI', { exact: true }).count(),
      paidCheckboxCount: await page.getByRole('checkbox', { name: /платн|OpenAI/i }).count(),
      paidConsentGranted: false,
    };
    state.phase = 'history';
    await page.goto(origin + '/scans');
    await page.waitForTimeout(1000);
    state.historyOwnScan = (await page.locator(`a[href="/scans/${state.scanId}"]`).count()) > 0;
    await page.goto(`${origin}/scans/${state.scanId}`);
    await page.locator('.scan-report-overview').waitFor();
    state.persistedReportReload = await page.locator('.scan-report-overview').isVisible();
    state.phase = 'checkpoint-no-ai';

    if (state.failure) {
      state.priorRunnerFailures ??= [];
      state.priorRunnerFailures.push(state.failure);
      delete state.failure;
    }
  } else {
    state.phase = 'scan-running-resume-only';
  }
} catch (e) {
  state.failure = {
    phase: state.phase,
    errorType: e.name,
    diagnostic: e.message
      .split('\n')[0]
      .replaceAll(owner.email, '[masked]')
      .replaceAll(owner.password, '[masked]')
      .slice(0, 160),
    parseFailure: /JSON|Unexpected/.test(e.message),
    networkFailure: /fetch|Network|network/.test(e.message),
    code:
      e.name === 'TimeoutError'
        ? 'UI_TIMEOUT'
        : (e.message.match(/READ_HTTP_\d+/)?.[0] ?? 'RUNNER_ASSERTION_OR_IO'),
  };
  state.phase = state.scanId ? 'resume-own-scan-only' : 'stopped-no-relaunch';
} finally {
  clearTimeout(timer);
  await context?.close();
  await save();
  console.log(JSON.stringify(state));
}
