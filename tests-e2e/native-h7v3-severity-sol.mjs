import { chromium } from '@playwright/test';
import { mkdir, access, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
import { ADVISORY_SOURCES } from '../server/api/src/worker/vuln-advisory.ts';
import { PUBLIC_VULN_SOURCES } from '../server/api/src/worker/vuln-findings.ts';
const origin = 'http://127.0.0.1:8081',
  scanId = '305a55de-6d94-4af6-a653-2bd117e1ec85',
  base = `/api/v1/browser/scans/${scanId}`;
const dir = fileURLToPath(new URL('../test-results/native-h7v3-severity-sol/', import.meta.url));
process.umask(0o077);
await mkdir(dir, { mode: 0o700, recursive: true });
try {
  await access(dir + 'evidence.json');
  throw Error('EXISTING_DIAGNOSTIC_NO_RETRY');
} catch (e) {
  if (e.code !== 'ENOENT') {
    throw e;
  }
}
const evidence = {
  scanId,
  budget: 6,
  manualGets: 0,
  postRequests: 0,
  denied: 0,
  statuses: [],
  rows: 0,
  sourceCounts: {},
  nonArray: 0,
  empty: 0,
  legacyMembershipRejected: 0,
  publicMembershipRejected: 0,
  unsortedOrDuplicate: 0,
  legacyRejectedPublicIds: [],
  pageCoverageStable: true,
  bootstrap: 'inert caller document; native API not mocked',
};
let context, timer;
try {
  context = await chromium.launchPersistentContext(
    fileURLToPath(new URL('../test-results/native-h7v3-sol/browser/', import.meta.url)),
    { headless: true, args: [...BROWSER_ARGS], serviceWorkers: 'block' },
  );
  timer = setTimeout(() => void context.close(), 90000);
  timer.unref();
  await context.route('**/*', (route) => {
    const r = route.request(),
      u = new URL(r.url());

    if (r.isNavigationRequest() && u.href === origin + '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Own severity metadata only</title>',
      });
    }

    if (r.method() !== 'GET') {
      evidence.postRequests++;
      evidence.denied++;

      return route.abort();
    }

    if (
      u.origin !== origin ||
      ![base + '/vuln', base + '/llm/readiness'].includes(u.pathname) ||
      evidence.manualGets >= 6
    ) {
      evidence.denied++;

      return route.abort();
    }

    evidence.manualGets++;

    return route.continue();
  });
  for (const old of context.pages()) {
    await old.close();
  }
  const page = await context.newPage();
  await page.goto(origin + '/');
  let cursor = 0,
    pages = 0;
  do {
    const v = await page.evaluate(
      async ({ path, advisory, publicSources }) => {
        const r = await fetch(path, { signal: AbortSignal.timeout(12000) }),
          v = await r.json();
        const out = {
          status: r.status,
          nextCursor: v.nextCursor ?? null,
          rows: 0,
          sourceCounts: {},
          nonArray: 0,
          empty: 0,
          legacyMembershipRejected: 0,
          publicMembershipRejected: 0,
          unsortedOrDuplicate: 0,
          rejectedPublicIds: [],
          coverage: { outcome: v.outcome, findingCount: v.findingCount, profile: v.profile },
        };
        for (const f of v.findings ?? []) {
          out.rows++;
          const s = f.severitySources;

          if (!Array.isArray(s)) {
            out.nonArray++;
            continue;
          }

          if (!s.length) {
            out.empty++;
          }

          const legacyBad = s.some((x) => !advisory.includes(x)),
            publicBad = s.some((x) => !publicSources.includes(x));

          if (legacyBad) {
            out.legacyMembershipRejected++;
          }

          if (publicBad) {
            out.publicMembershipRejected++;
          }

          if (s.some((x, i) => i > 0 && String(s[i - 1]) >= x)) {
            out.unsortedOrDuplicate++;
          }

          for (const source of s) {
            const name = publicSources.includes(source) ? source : 'UNKNOWN_NOT_SAVED';
            out.sourceCounts[name] = (out.sourceCounts[name] ?? 0) + 1;
          }

          if (
            legacyBad &&
            out.rejectedPublicIds.length < 12 &&
            /^(CVE-\d{4}-\d{4,12}|TEMP-\d{7}-[A-F0-9]{6}|DLA-\d+-\d+)$/.test(f.cveId)
          ) {
            out.rejectedPublicIds.push(f.cveId);
          }
        }

        return out;
      },
      {
        path: `${base}/vuln?cursor=${cursor}&limit=100`,
        advisory: [...ADVISORY_SOURCES],
        publicSources: [...PUBLIC_VULN_SOURCES],
      },
    );
    evidence.statuses.push({ endpoint: 'vuln', page: pages, status: v.status });

    if (v.status !== 200) {
      throw Error('LEGACY_HTTP_NOT_OK');
    }

    evidence.coverage ??= v.coverage;
    evidence.pageCoverageStable &&= JSON.stringify(evidence.coverage) === JSON.stringify(v.coverage);
    for (const k of [
      'rows',
      'nonArray',
      'empty',
      'legacyMembershipRejected',
      'publicMembershipRejected',
      'unsortedOrDuplicate',
    ]) {
      evidence[k] += v[k];
    }
    for (const [k, n] of Object.entries(v.sourceCounts)) {
      evidence.sourceCounts[k] = (evidence.sourceCounts[k] ?? 0) + n;
    }
    evidence.legacyRejectedPublicIds.push(
      ...v.rejectedPublicIds.slice(0, 12 - evidence.legacyRejectedPublicIds.length),
    );
    cursor = v.nextCursor;
    pages++;

    if (cursor !== null && (!Number.isSafeInteger(cursor) || pages >= 5)) {
      throw Error('CURSOR_OR_PAGE_BOUND');
    }
  } while (cursor !== null);
  evidence.pages = pages;
  const ready = await page.evaluate(async (path) => {
    const r = await fetch(path, { signal: AbortSignal.timeout(12000) }),
      v = await r.json();

    return {
      status: r.status,
      errorCode: typeof v.errorCode === 'string' && /^[A-Z_]{1,80}$/.test(v.errorCode) ? v.errorCode : null,
    };
  }, base + '/llm/readiness');
  evidence.statuses.push({ endpoint: 'readiness', ...ready });
  evidence.debianInLegacy = ADVISORY_SOURCES.includes('debian');
  evidence.debianInPublic = PUBLIC_VULN_SOURCES.includes('debian');
  evidence.phase = 'severity-checkpoint-complete';
} catch (e) {
  evidence.phase = 'partial';
  evidence.errorType = e.name;
  evidence.errorCode = ['LEGACY_HTTP_NOT_OK', 'CURSOR_OR_PAGE_BOUND'].includes(e.message)
    ? e.message
    : 'BOUNDED_DIAGNOSTIC_FAILURE';
} finally {
  clearTimeout(timer);
  await context?.close();
  evidence.browserClosed = true;
  await writeFile(dir + 'evidence.json', JSON.stringify(evidence, null, 2), { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify(evidence));
}
