import { chromium } from '@playwright/test';
import { readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
const dir = fileURLToPath(new URL('../test-results/native-h7v3-diagnostic-sol/', import.meta.url));
const previous = JSON.parse(await readFile(dir + 'evidence.json', 'utf8'));
try {
  await access(dir + 'config-evidence.json');
  throw Error('EXISTING_DIAGNOSTIC_NO_RETRY');
} catch (e) {
  if (e.code !== 'ENOENT') {
    throw e;
  }
}

if (previous.manualGets + 1 > 20) {
  throw Error('REQUEST_BUDGET');
}

process.umask(0o077);
const origin = 'http://127.0.0.1:8081',
  scanId = '305a55de-6d94-4af6-a653-2bd117e1ec85',
  path = `/api/v1/browser/scans/${scanId}`;
let context, timer;
const evidence = {
  manualGets: 0,
  cumulativeGets: previous.manualGets,
  budget: 20,
  postRequests: 0,
  denied: 0,
};
try {
  context = await chromium.launchPersistentContext(
    fileURLToPath(new URL('../test-results/native-h7v3-sol/browser/', import.meta.url)),
    { headless: true, args: [...BROWSER_ARGS], serviceWorkers: 'block' },
  );
  timer = setTimeout(() => void context.close(), 40000);
  timer.unref();
  await context.route('**/*', (route) => {
    const r = route.request(),
      u = new URL(r.url());

    if (r.isNavigationRequest() && u.href === origin + '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Owned metadata diagnostic</title>',
      });
    }

    if (r.method() !== 'GET') {
      evidence.postRequests++;
      evidence.denied++;

      return route.abort();
    }

    if (u.origin !== origin || u.pathname !== path || evidence.manualGets >= 1) {
      evidence.denied++;

      return route.abort();
    }

    evidence.manualGets++;
    evidence.cumulativeGets++;

    return route.continue();
  });
  for (const old of context.pages()) {
    await old.close();
  }
  const page = await context.newPage();
  await page.goto(origin + '/');
  evidence.config = await page.evaluate(async (path) => {
    const r = await fetch(path, { signal: AbortSignal.timeout(12000) }),
      v = await r.json(),
      p = v.perCheck?.config ?? {},
      c = v.config ?? {};
    const primitive = (x) =>
      Object.fromEntries(
        [
          'outcome',
          'coverage',
          'findingCount',
          'componentCount',
          'scannerVersion',
          'checkedAt',
          'reason',
          'errorCode',
        ]
          .filter((k) => k in x)
          .map((k) => [k, x[k]]),
      );
    const id = (x) => (typeof x === 'string' && /^[a-z0-9._-]{1,100}$/i.test(x) ? x : null);

    return {
      status: r.status,
      perCheck: primitive(p),
      configOutcome: primitive(c.config ?? {}),
      metadata: {
        checksVersion: id(c.checksVersion),
        resourcePolicyVersion: id(c.resourcePolicyVersion),
        supportedRuleCount: Array.isArray(c.supportedRuleIds) ? c.supportedRuleIds.length : null,
        completedRuleCount: Array.isArray(c.completedRuleIds) ? c.completedRuleIds.length : null,
        findingCount: Array.isArray(c.findings) ? c.findings.length : null,
      },
      outcomeMatches: c.config?.outcome === p.outcome,
      findingCountMatches: c.findings?.length === p.findingCount,
      configKeys: Object.keys(c),
    };
  }, path);
  evidence.phase = 'config-metadata-complete';
} catch (e) {
  evidence.phase = 'partial';
  evidence.errorType = e.name;
} finally {
  clearTimeout(timer);
  await context?.close();
  await writeFile(dir + 'config-evidence.json', JSON.stringify(evidence, null, 2), {
    mode: 0o600,
    flag: 'wx',
  });
  console.log(JSON.stringify(evidence));
}
