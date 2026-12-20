import { chromium } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
import { allowedRead, BASE, SCAN, ORIGIN } from './native-h7v3-paid-sol.mjs';
const dir = fileURLToPath(new URL('../test-results/native-h7v3-summary-visual-49/', import.meta.url));
process.umask(0o077);
await mkdir(dir, { mode: 0o700, recursive: true });
const evidence = {
  runId: randomUUID(),
  manualGets: 0,
  priorManualGets: 5,
  maxCumulativeManualGets: 8,
  requests: 0,
  maxRequests: 100,
  postAttempts: 0,
  denied: 0,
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
  timer = setTimeout(() => void context.close(), 120000);
  timer.unref();
  await context.route('**/*', (route) => {
    const r = route.request();

    if (r.method() !== 'GET') {
      evidence.postAttempts++;
      evidence.denied++;

      return route.abort();
    }

    if (++evidence.requests > 100 || r.redirectedFrom() || !allowedRead(r.url())) {
      evidence.denied++;

      return route.abort();
    }

    return route.continue();
  });
  for (const old of context.pages()) {
    await old.close();
  }
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(`${ORIGIN}/scans/${SCAN}`);
  const output = page.getByLabel('ИИ-разбор отчёта', { exact: true });
  await output.waitFor({ state: 'visible' });
  evidence.manualGets++;
  evidence.metadata = await page.evaluate(async (p) => {
    const r = await fetch(p, { signal: AbortSignal.timeout(12000) }),
      v = await r.json();
    const limitations = [
      'invalid_metadata',
      'redaction',
      'field_limit',
      'assessment_limit',
      'reference_limit',
      'finding_budget',
      'scan_budget',
      'report_budget',
    ];

    return {
      status: r.status,
      totalFindings: v.contextSelection?.totalFindings,
      selectedFindings: v.contextSelection?.selectedFindings,
      omittedFindings: v.contextSelection?.omittedFindings,
      paragraphs: (v.hypotheses ?? []).map((h) => ({
        citations: h.citations.length,
        facts: (v.scannerFacts ?? [])
          .filter((f) => h.citations.includes(f.findingId))
          .map((f) => ({
            check: ['vuln', 'config', 'secret'].includes(f.check) ? f.check : null,
            advisoryState: ['available', 'omitted', 'unknown'].includes(f.advisoryState)
              ? f.advisoryState
              : null,
            conflictState: ['none', 'present', 'unknown'].includes(f.conflictState) ? f.conflictState : null,
            limitations: (f.limitations ?? []).filter((x) => limitations.includes(x)),
          })),
      })),
    };
  }, BASE + '/llm/summary');
  const explanation = output.locator('details.scan-summary-explanation');

  if ((await explanation.getAttribute('open')) === null) {
    await explanation.locator(':scope > summary').click();
  }

  const paragraphs = explanation.locator(':scope > div');
  for (let i = 1; i < (await paragraphs.count()); i++) {
    const details = paragraphs.nth(i).locator('details');

    if ((await details.getAttribute('open')) === null) {
      await details.locator(':scope > summary').click();
    }

    const file = `${evidence.runId}-citation-${i + 1}-desktop.png`;
    await details.screenshot({ path: dir + file });
    evidence.screenshots.push(file);
  }
  await page.setViewportSize({ width: 375, height: 960 });

  if ((await explanation.getAttribute('open')) !== null) {
    await explanation.locator(':scope > summary').click();
  }

  await page.locator('#scan-a1-ai').click();
  const skip = page.locator('.site-skip-link');
  evidence.skipLinkFocused = await skip.evaluate((el) => el === document.activeElement);
  evidence.skipLinkIntersectsViewport = await skip.evaluate((el) => {
    const r = el.getBoundingClientRect();

    return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  });
  const file = `${evidence.runId}-summary-after-pointer-focus-mobile.png`;
  await page.locator('.scan-a1__ai').screenshot({ path: dir + file });
  evidence.screenshots.push(file);
  evidence.status = 'SOURCES_AND_FOCUS_CAPTURED';
} catch (e) {
  evidence.status = 'PARTIAL';
  evidence.failureType = e.name;
} finally {
  clearTimeout(timer);
  await context?.close();
  evidence.browserClosed = true;
  evidence.cumulativeManualGets = 5 + evidence.manualGets;
  await writeFile(dir + evidence.runId + '-sources-evidence.json', JSON.stringify(evidence, null, 2), {
    mode: 0o600,
    flag: 'wx',
  });
  console.log(JSON.stringify(evidence));
}
