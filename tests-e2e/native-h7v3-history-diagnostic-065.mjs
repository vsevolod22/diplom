import { chromium } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
const origin = 'http://127.0.0.1:8081',
  base = '/api/v1/browser/scans/305a55de-6d94-4af6-a653-2bd117e1ec85';
const dir = fileURLToPath(new URL('../test-results/native-h7v3-history-diagnostic-065/', import.meta.url));
const previous = fileURLToPath(new URL('../test-results/native-h7v3-paid-sol/', import.meta.url));
process.umask(0o077);
await mkdir(dir, { recursive: true, mode: 0o700 });
const expected = JSON.parse(await readFile(previous + 'state.json', 'utf8')).summaryHash;
const evidence = {
  runId: randomUUID(),
  manualGets: 0,
  budget: 5,
  postRequests: 0,
  denied: 0,
  baselineAvailable: false,
  baselineRecordsChecked: 0,
  observations: {},
};
// Prior runner records are sanitized metadata. Never inspect browser profile or credentials.
for (const name of await readdir(previous)) {
  if (name.endsWith('evidence.json')) {
    evidence.baselineRecordsChecked++;
    const old = JSON.parse(await readFile(previous + name, 'utf8'));

    if (old.usageSnapshot?.available === true && old.usageSnapshot.scan?.used) {
      evidence.baselineAvailable = true;
    }
  }
}
let context, timer;
try {
  context = await chromium.launchPersistentContext(
    fileURLToPath(new URL('../test-results/native-h7v3-sol/browser/', import.meta.url)),
    { headless: true, args: [...BROWSER_ARGS], serviceWorkers: 'block' },
  );
  timer = setTimeout(() => void context.close(), 60000);
  timer.unref();
  const suffixes = ['/llm/history', '/llm/chat/context', '/llm/usage', '/llm/summary'];
  await context.route('**/*', (route) => {
    const r = route.request(),
      u = new URL(r.url());

    if (r.isNavigationRequest() && u.href === origin + '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Own read-only history metadata</title>',
      });
    }

    if (r.method() !== 'GET') {
      evidence.postRequests++;
      evidence.denied++;

      return route.abort();
    }

    if (
      u.origin !== origin ||
      u.search ||
      !suffixes.some((s) => u.pathname === base + s) ||
      evidence.manualGets >= 5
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
  for (const suffix of suffixes) {
    const result = await page.evaluate(
      async ({ path, suffix, expected }) => {
        const r = await fetch(path, { signal: AbortSignal.timeout(12000) });
        const v = await r.json();
        const out = { httpStatus: r.status };

        if (r.status !== 200) {
          out.errorCode =
            typeof v.errorCode === 'string' && /^[A-Z0-9_]{1,80}$/.test(v.errorCode) ? v.errorCode : null;

          return out;
        }

        const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null);

        if (suffix === '/llm/history') {
          return {
            ...out,
            turnCount: Array.isArray(v.turns) ? v.turns.length : null,
            pending: v.pending !== null && v.pending !== undefined,
            revision: count(v.revision),
          };
        }

        if (suffix === '/llm/chat/context') {
          return {
            ...out,
            pending: typeof v.pending === 'boolean' ? v.pending : null,
            revision: count(v.revision),
          };
        }

        if (suffix === '/llm/summary') {
          const ordered = (x) =>
            Array.isArray(x)
              ? x.map(ordered)
              : x && typeof x === 'object'
                ? Object.fromEntries(
                    Object.keys(x)
                      .sort()
                      .map((k) => [k, ordered(x[k])]),
                  )
                : x;
          const bytes = new TextEncoder().encode(JSON.stringify(ordered(v)));
          const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
            .map((n) => n.toString(16).padStart(2, '0'))
            .join('');

          return { ...out, summaryHashUnchanged: hash === expected };
        }

        const vector = (x) =>
          Object.fromEntries(
            ['input', 'output', 'costMicros'].map((k) => [k, x?.[k] === null ? null : count(x?.[k])]),
          );
        const scope = (x) => ({ used: vector(x?.used), held: vector(x?.held), carried: vector(x?.carried) });

        return {
          ...out,
          available: v.available === true,
          status: ['ready', 'warning', 'exhausted', 'policy_fault', 'disabled', 'unavailable'].includes(
            v.reason,
          )
            ? v.reason
            : null,
          monetaryLimit: ['capped', 'uncapped'].includes(v.monetaryLimit) ? v.monetaryLimit : null,
          quotaAdmissionStatus: ['fits', 'insufficient', 'policy_fault', 'unavailable'].includes(
            v.admission?.status,
          )
            ? v.admission.status
            : null,
          ...(v.available ? { user: scope(v.user), scan: scope(v.scan) } : {}),
        };
      },
      { path: base + suffix, suffix, expected },
    );
    evidence.observations[suffix.replace('/llm/', '')] = result;
  }
  evidence.deltaStatus = evidence.baselineAvailable
    ? 'BASELINE_FOUND_REQUIRES_SEPARATE_VERIFIED_BINDING_WINDOW_COMPARISON'
    : 'NO_PREVIOUS_SAFE_USAGE_BASELINE_NO_DELTA_CLAIM';
  evidence.phase = 'read-only-diagnostic-complete';
} catch (e) {
  evidence.phase = 'partial';
  evidence.errorType = e.name;
} finally {
  clearTimeout(timer);
  await context?.close();
  evidence.browserClosed = true;
  await writeFile(dir + evidence.runId + '-evidence.json', JSON.stringify(evidence, null, 2), {
    mode: 0o600,
    flag: 'wx',
  });
  console.log(JSON.stringify(evidence));
}
