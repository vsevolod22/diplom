import { chromium } from '@playwright/test';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
import { allowedRead, fingerprint, BASE, SCAN, ORIGIN } from './native-h7v3-paid-sol.mjs';
const dir = fileURLToPath(new URL('../test-results/native-h7v3-summary-visual-49/', import.meta.url));
const ledgerPath = fileURLToPath(new URL('../test-results/native-h7v3-paid-sol/state.json', import.meta.url));
process.umask(0o077);
await mkdir(dir, { mode: 0o700, recursive: true });
const originalLedger = await readFile(ledgerPath),
  ledger = JSON.parse(originalLedger);
const evidence = {
  runId: randomUUID(),
  manualGets: 0,
  maxManualGets: 8,
  requests: 0,
  maxRequests: 200,
  postAttempts: 0,
  denied: 0,
  pageErrors: 0,
  widths: {},
  screenshots: [],
};
let context, timer;
try {
  context = await chromium.launchPersistentContext(
    fileURLToPath(new URL('../test-results/native-h7v3-sol/browser/', import.meta.url)),
    {
      headless: true,
      args: [...BROWSER_ARGS],
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 960 },
      reducedMotion: 'reduce',
    },
  );
  timer = setTimeout(() => void context.close(), 180000);
  timer.unref();
  await context.route('**/*', (route) => {
    const r = route.request();

    if (r.method() !== 'GET') {
      evidence.postAttempts++;
      evidence.denied++;

      return route.abort();
    }

    if (++evidence.requests > 200 || r.redirectedFrom() || !allowedRead(r.url())) {
      evidence.denied++;

      return route.abort();
    }

    return route.continue();
  });
  await context.routeWebSocket('**/*', (socket) => {
    evidence.denied++;
    socket.close();
  });
  for (const old of context.pages()) {
    await old.close();
  }
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', () => evidence.pageErrors++);
  await page.goto(ORIGIN + '/account');
  const details = page.locator('details.demo-auth__preferences');
  await details.waitFor({ state: 'visible' });

  if ((await details.getAttribute('open')) === null) {
    await details.locator(':scope > summary').click();
  }

  const prefs = details.getByRole('region', { name: 'Настройки отчётов', exact: true });
  evidence.preferences = {
    autoSummaryOff: (await prefs.getByLabel('ИИ-разбор', { exact: true }).inputValue()) === 'off',
    advisoryOriginal:
      (await prefs.getByLabel('Язык исходных описаний уязвимостей', { exact: true }).inputValue()) ===
      'original',
    changed: false,
  };

  if (!evidence.preferences.autoSummaryOff) {
    throw Error('AUTOMATION_NOT_OFF');
  }

  const get = async (suffix) => {
    if (++evidence.manualGets > 8) {
      throw Error('MANUAL_GET_BOUND');
    }

    return page.evaluate(async (path) => {
      const r = await fetch(path, { signal: AbortSignal.timeout(12000) });

      if (!r.ok) {
        throw Error('GET_NOT_OK');
      }

      return r.json();
    }, BASE + suffix);
  };
  const shot = async (node, name, mask = []) => {
    const file = `${evidence.runId}-${name}.png`;
    await node.screenshot({ path: dir + file, mask });
    evidence.screenshots.push(file);
  };
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(`${ORIGIN}/scans/${SCAN}`);
    await page.reload();
    await page.locator('.scan-report-overview').waitFor();
    const summary = await get('/llm/summary'),
      history = await get('/llm/history');
    const output = page.getByLabel('ИИ-разбор отчёта', { exact: true });
    await output.waitFor({ state: 'visible' });
    const panel = page.locator('.scan-a1__ai'),
      explanation = output.locator('details.scan-summary-explanation');
    const observations = {
      summaryHashUnchanged: fingerprint(summary) === ledger.summaryHash,
      paragraphs: summary.hypotheses?.length ?? null,
      history: {
        turnCount: history.turns?.length ?? null,
        pending: !!history.pending,
        revision: history.revision,
      },
      documentOverflow: await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    };
    await shot(page.locator('.scan-report-overview'), `overview-${width}`);

    if ((await explanation.getAttribute('open')) !== null) {
      await explanation.locator(':scope > summary').click();
    }

    await shot(panel, `summary-collapsed-${width}`);
    await explanation.locator(':scope > summary').click();
    const paragraphs = explanation.locator(':scope > div');
    observations.paragraphLayout = await paragraphs.evaluateAll((rows) =>
      rows.map((r) => ({
        width: Math.round(r.getBoundingClientRect().width),
        overflow: r.scrollWidth - r.clientWidth,
      })),
    );

    if (width === 1280) {
      await shot(explanation, 'summary-explanation-desktop');
    } else {
      await shot(paragraphs.first(), 'summary-first-mobile');
      await shot(paragraphs.last(), 'summary-last-mobile');
    }

    const source = paragraphs.first().locator('details');

    if ((await source.getAttribute('open')) === null) {
      await source.locator(':scope > summary').click();
    }

    await shot(source, `first-citation-${width}`);
    const chat = page.getByRole('region', { name: 'Чат по отчёту', exact: true });
    await chat.waitFor({ state: 'visible' });
    observations.chat = {
      articles: await chat.locator('article').count(),
      capacityErrorVisible: await chat.evaluate((el) =>
        /LLM_HISTORY_CAPACITY|история заполнена|хранилище истории заполнено|лимит истории/i.test(
          el.innerText,
        ),
      ),
      sendVisible: await chat.getByRole('button', { name: 'Отправить вопрос', exact: true }).isVisible(),
      sendEnabledWithEmptyQuestion: await chat
        .getByRole('button', { name: 'Отправить вопрос', exact: true })
        .isEnabled(),
      refreshHistoryVisible: (await chat.getByRole('button', { name: /Обновить историю/ }).count()) > 0,
    };
    await shot(chat, `chat-after-reload-${width}`, [chat.locator('textarea'), chat.locator('article')]);
    observations.documentOverflowAfterExpanding = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    evidence.widths[width] = observations;
  }
  const c = await get('/llm/chat/context');
  evidence.chatContext = { pending: c.pending, revision: c.revision };
  evidence.status = 'CAPTURED_FOR_HUMAN_VISUAL_REVIEW';
} catch (e) {
  evidence.status = 'PARTIAL';
  evidence.failure = {
    name: e.name,
    code: /^[A-Z_]{1,80}$/.test(e.message) ? e.message : 'UI_OR_READ_FAILURE',
  };
} finally {
  clearTimeout(timer);
  await context?.close();
  evidence.browserClosed = true;
  evidence.ledgerBytesUnchanged =
    createHash('sha256')
      .update(await readFile(ledgerPath))
      .digest('hex') === createHash('sha256').update(originalLedger).digest('hex');
  await writeFile(dir + evidence.runId + '-evidence.json', JSON.stringify(evidence, null, 2), {
    mode: 0o600,
    flag: 'wx',
  });
  console.log(JSON.stringify(evidence));
}
