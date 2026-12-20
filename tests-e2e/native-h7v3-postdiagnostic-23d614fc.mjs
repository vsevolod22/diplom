import { chromium } from '@playwright/test';
import { randomUUID, createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
const origin = 'http://127.0.0.1:8081',
  base = '/api/v1/browser/scans/305a55de-6d94-4af6-a653-2bd117e1ec85';
const root = fileURLToPath(new URL('../test-results/native-h7v3-recovery-7f/', import.meta.url));
const previous = JSON.parse(
  await readFile(root + '23d614fc-d1bf-4add-a27b-0849a9a6fa4c-evidence.json', 'utf8'),
);
const ledger = fileURLToPath(new URL('../test-results/native-h7v3-paid-sol/state.json', import.meta.url)),
  oldBytes = await readFile(ledger);
process.umask(0o077);
await mkdir(root, { mode: 0o700, recursive: true });
const evidence = {
  runId: randomUUID(),
  manualGets: 0,
  budget: 4,
  postAttempts: 0,
  denied: 0,
  baselineActuallyRecorded: !!previous.usageBefore,
  observations: {},
  savedDiagnostics: {
    applicationError: previous.applicationError ?? null,
    chatHttpStatus: previous.chatHttpStatus ?? null,
    safeHeadersCaptured: false,
    terminalFailureCaptured: false,
    receiptCaptured: !!previous.chat?.receipt,
  },
};
// The existing record contains finite metadata only; do not inspect caches/HAR/profile contents.
for (const key of ['safeResponseHeaders', 'responseHeaders', 'failureDiagnostics']) {
  if (previous[key] && typeof previous[key] === 'object') {
    const values = previous[key];
    const selected = {};
    for (const [name, value] of Object.entries(values)) {
      if (
        /^x-llm-(failure-(phase|reason)|grounding-[a-z-]+|language-[a-z-]+)$/i.test(name) &&
        typeof value === 'string' &&
        /^[a-z0-9_-]{1,80}$/i.test(value)
      ) {
        selected[name.toLowerCase()] = value;
      }
    }

    if (Object.keys(selected).length) {
      evidence.savedDiagnostics.safeHeadersCaptured = true;
      evidence.savedDiagnostics.safeHeaders = selected;
    }
  }
}

if (previous.terminal?.failure && typeof previous.terminal.failure === 'object') {
  evidence.savedDiagnostics.terminalFailureCaptured = true;
}

let context, timer;
try {
  context = await chromium.launchPersistentContext(
    fileURLToPath(new URL('../test-results/native-h7v3-sol/browser/', import.meta.url)),
    { headless: true, args: [...BROWSER_ARGS], serviceWorkers: 'block' },
  );
  timer = setTimeout(() => void context.close(), 60000);
  timer.unref();
  const endpoints = ['usage', 'history', 'summary'];
  await context.route('**/*', (route) => {
    const r = route.request(),
      u = new URL(r.url());

    if (r.isNavigationRequest() && u.href === origin + '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Own read-only post-attempt metadata</title>',
      });
    }

    if (r.method() !== 'GET') {
      evidence.postAttempts++;
      evidence.denied++;

      return route.abort();
    }

    if (
      u.origin !== origin ||
      u.search ||
      !endpoints.some((s) => u.pathname === base + '/llm/' + s) ||
      evidence.manualGets >= 4
    ) {
      evidence.denied++;

      return route.abort();
    }

    evidence.manualGets++;

    return route.continue();
  });
  for (const p of context.pages()) {
    await p.close();
  }
  const page = await context.newPage();
  await page.goto(origin + '/');
  for (const endpoint of endpoints) {
    const result = await page.evaluate(
      async ({ path, endpoint, expected }) => {
        const r = await fetch(path, { signal: AbortSignal.timeout(12000) }),
          v = await r.json();
        const meta = { httpStatus: r.status };

        if (r.status !== 200) {
          return {
            ...meta,
            errorCode:
              typeof v.errorCode === 'string' && /^[A-Z0-9_]{1,80}$/.test(v.errorCode) ? v.errorCode : null,
          };
        }

        if (endpoint === 'history') {
          return {
            ...meta,
            turnCount: Array.isArray(v.turns) ? v.turns.length : null,
            turnStates: Array.isArray(v.turns)
              ? v.turns.reduce((a, t) => {
                  const k = ['pending', 'completed', 'failed', 'cancelled', 'interrupted'].includes(t.state)
                    ? t.state
                    : 'unknown';
                  a[k] = (a[k] ?? 0) + 1;

                  return a;
                }, {})
              : null,
            pending: !!v.pending,
            revision: v.revision,
          };
        }

        if (endpoint === 'summary') {
          const order = (x) =>
            Array.isArray(x)
              ? x.map(order)
              : x && typeof x === 'object'
                ? Object.fromEntries(
                    Object.keys(x)
                      .sort()
                      .map((k) => [k, order(x[k])]),
                  )
                : x;
          const bytes = await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(JSON.stringify(order(v))),
          );
          const hash = Array.from(new Uint8Array(bytes))
            .map((x) => x.toString(16).padStart(2, '0'))
            .join('');

          return { ...meta, summaryHashUnchanged: hash === expected };
        }

        const vector = (x) =>
          Object.fromEntries(
            ['input', 'output', 'costMicros'].map((k) => [
              k,
              Number.isSafeInteger(x?.[k]) && x[k] >= 0 ? x[k] : null,
            ]),
          );
        const scope = (x) => ({ used: vector(x?.used), held: vector(x?.held), carried: vector(x?.carried) });

        return {
          ...meta,
          available: v.available === true,
          status: ['ready', 'warning', 'exhausted', 'policy_fault', 'disabled', 'unavailable'].includes(
            v.reason,
          )
            ? v.reason
            : null,
          monetaryLimit: ['uncapped', 'capped'].includes(v.monetaryLimit) ? v.monetaryLimit : null,
          windowStart: v.window?.start ?? null,
          ...(v.available ? { user: scope(v.user), scan: scope(v.scan) } : {}),
        };
      },
      { path: base + '/llm/' + endpoint, endpoint, expected: previous.prior.summaryHash },
    );
    evidence.observations[endpoint] = result;
  }
  const before = previous.usageBefore,
    after = evidence.observations.usage;

  if (
    before?.available &&
    after.available &&
    before.windowStart === after.windowStart &&
    evidence.observations.summary.summaryHashUnchanged
  ) {
    let valid = true;
    const delta = {};
    for (const scope of ['user', 'scan']) {
      delta[scope] = {};
      for (const group of ['used', 'held', 'carried']) {
        delta[scope][group] = {};
        for (const key of ['input', 'output', 'costMicros']) {
          const a = before[scope]?.[group]?.[key],
            b = after[scope]?.[group]?.[key];

          if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
            valid = false;
            delta[scope][group][key] = null;
          } else {
            delta[scope][group][key] = b - a;
          }
        }
      }
    }
    evidence.usageComparison = {
      validSameWindowAggregate: valid,
      delta,
      receiptMatched: evidence.savedDiagnostics.receiptCaptured ? 'NOT_EVALUATED' : null,
      costBasis: 'server-estimated-configured-rates-not-invoice',
      independentProviderInvoiceVerified: false,
    };
  } else {
    evidence.usageComparison = {
      validSameWindowAggregate: false,
      reason: 'baseline_window_summary_or_usage_unavailable',
    };
  }

  evidence.status = 'READ_ONLY_DIAGNOSTIC_COMPLETE';
} catch (e) {
  evidence.status = 'PARTIAL';
  evidence.errorType = e.name;
} finally {
  clearTimeout(timer);
  await context?.close();
  evidence.browserClosed = true;
  evidence.priorLedgerBytesUnchanged =
    createHash('sha256')
      .update(await readFile(ledger))
      .digest('hex') === createHash('sha256').update(oldBytes).digest('hex');
  await writeFile(root + evidence.runId + '-post-diagnostic.json', JSON.stringify(evidence, null, 2), {
    mode: 0o600,
    flag: 'wx',
  });
  console.log(JSON.stringify(evidence));
}
