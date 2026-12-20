import { chromium } from '@playwright/test';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
import { safeRemediationFields } from '../server/api/src/llm/remediation-identifiers.ts';
import {
  publicPackageName,
  publicPackageVersion,
  publicVulnerabilityKind,
} from '../server/api/src/worker/public-image-evidence.ts';
import {
  validateDbEvidence,
  validateDbIdentity,
  CURRENT_DB_POLICY,
} from '../server/api/src/worker/cve-db-evidence.ts';
const origin = 'http://127.0.0.1:8081',
  scanId = '305a55de-6d94-4af6-a653-2bd117e1ec85',
  base = `/api/v1/browser/scans/${scanId}`;
const dir = fileURLToPath(new URL('../test-results/native-h7v3-diagnostic-sol/', import.meta.url));
const profile = fileURLToPath(new URL('../test-results/native-h7v3-sol/browser/', import.meta.url));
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
  manualGets: 0,
  budget: 20,
  postRequests: 0,
  denied: 0,
  bootstrap: 'inert document only; API responses not mocked',
  statuses: [],
  checks: {},
};
let context, timer;

function basic(v) {
  if (!v || typeof v !== 'object') {
    return null;
  }

  const out = {
    outcome: v.outcome,
    scope: 'image',
    reason: v.reason ?? null,
    errorCode: v.errorCode ?? null,
  };
  for (const k of ['findingCount', 'componentCount', 'scannerVersion', 'checkedAt']) {
    if (k in v) {
      out[k] = v[k];
    }
  }

  return out;
}

function coverage(v, sbom = false) {
  if (!v) {
    return null;
  }

  const out = basic(v);
  for (const k of ['os', 'node']) {
    out[k] =
      v[k] === undefined || (sbom && k === 'os')
        ? { outcome: 'unknown', reason: 'NOT_REPORTED' }
        : basic(v[k]);
  }
  out.db = v.db ?? { outcome: 'unknown', reason: 'NOT_REPORTED' };

  if (v.resultContractVersion !== undefined) {
    out.dbPolicy = v.dbPolicy;
  }

  return out;
}

function metadata(v) {
  if (!v) {
    return null;
  }

  return Object.fromEntries(
    [
      'outcome',
      'reason',
      'errorCode',
      'coverage',
      'scope',
      'findingCount',
      'componentCount',
      'scannerVersion',
      'checkedAt',
      'resultContractVersion',
      'workerCheckedAt',
      'usableUntil',
      'dbPolicy',
      'db',
      'os',
      'node',
    ]
      .filter((k) => k in v)
      .map((k) => [k, v[k]]),
  );
}

function predicates(v, sbomInventory = false) {
  const failures = [];
  const visit = (x, path) => {
    if (!x) {
      return;
    }

    if (!['checked', 'failed', 'unsupported', 'skipped'].includes(x.outcome)) {
      failures.push(path + '.outcome');
    }

    if (x.coverage !== undefined && x.coverage !== 'image') {
      failures.push(path + '.coverage');
    }

    if (
      x.scannerVersion !== undefined &&
      x.scannerVersion !== null &&
      !/^\d+\.\d+\.\d+$/.test(x.scannerVersion)
    ) {
      failures.push(path + '.scannerVersion');
    }

    if (x.checkedAt !== undefined && !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+Z)?$/.test(x.checkedAt)) {
      failures.push(path + '.checkedAt');
    }
  };
  visit(v, 'coverage');
  for (const k of ['os', 'node']) {
    if (v[k] && !(sbomInventory && k === 'os')) {
      visit(v[k], k);
    }
  }

  if (v.db) {
    try {
      validateDbIdentity(v.db);
    } catch {
      failures.push('db.identity');
    }

    if (v.db.source !== `ghcr.io/aquasecurity/trivy-db@${v.db.manifestDigest}`) {
      failures.push('db.source');
    }
  }

  if (v.resultContractVersion !== undefined) {
    try {
      validateDbEvidence({ db: v.db, checkedAt: v.workerCheckedAt, dbPolicy: v.dbPolicy }, CURRENT_DB_POLICY);
    } catch {
      failures.push('db.evidence');
    }
  }

  return failures;
}

try {
  context = await chromium.launchPersistentContext(profile, {
    headless: true,
    args: [...BROWSER_ARGS],
    serviceWorkers: 'block',
  });
  timer = setTimeout(() => void context.close(), 180000);
  timer.unref();
  await context.route('**/*', async (route) => {
    const r = route.request(),
      u = new URL(r.url());

    if (r.isNavigationRequest() && u.href === origin + '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Owned account GET diagnostic</title>',
      });
    }

    if (r.method() !== 'GET') {
      evidence.postRequests++;
      evidence.denied++;

      return route.abort();
    }

    if (
      u.origin !== origin ||
      !(
        u.pathname === base ||
        ['/results', '/sbom', '/vuln', '/llm/readiness'].some((s) => u.pathname === base + s)
      ) ||
      evidence.manualGets >= 20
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
  // Reduce each response in the browser. Secret findings and arbitrary prose never leave it.
  const get = async (suffix) =>
    page.evaluate(async (path) => {
      const r = await fetch(path, { signal: AbortSignal.timeout(15000) });
      const v = await r.json();
      const known = [
        'outcome',
        'reason',
        'errorCode',
        'coverage',
        'scope',
        'findingCount',
        'componentCount',
        'scannerVersion',
        'checkedAt',
        'resultContractVersion',
        'workerCheckedAt',
        'usableUntil',
        'dbPolicy',
        'db',
        'os',
        'node',
      ];
      const shape = (x) => {
        if (!x || typeof x !== 'object') {
          return null;
        }

        return Object.fromEntries(known.filter((k) => k in x).map((k) => [k, x[k]]));
      };
      const isVuln = path.includes('/vuln?');

      return {
        status: r.status,
        errorCode: typeof v.errorCode === 'string' && /^[A-Z_]{1,80}$/.test(v.errorCode) ? v.errorCode : null,
        envelopeKeys: Object.keys(v),
        metadata: shape(v),
        coverage: shape(v.coverage),
        nextCursor: v.nextCursor ?? null,
        rowCount: Array.isArray(v.components)
          ? v.components.length
          : Array.isArray(v.findings)
            ? v.findings.length
            : null,
        rows: isVuln
          ? (v.findings ?? []).map((f) => ({
              cveId: f.cveId,
              ecosystem: f.ecosystem,
              packageName: f.packageName,
              installedVersion: f.installedVersion,
              fixedVersion: f.fixedVersion,
            }))
          : undefined,
        scan: path.endsWith('/' + v.scanId)
          ? {
              state: v.state,
              checks: v.checks,
              profile: v.profile,
              digest: v.digest,
              platform: v.platform,
              identifierCounts: v.identifierCounts,
              perCheck: Object.fromEntries(Object.entries(v.perCheck ?? {}).map(([k, x]) => [k, shape(x)])),
              configKeys: v.config ? Object.keys(v.config) : [],
            }
          : undefined,
      };
    }, base + suffix);
  const status = await get('');
  evidence.statuses.push({ endpoint: 'status', status: status.status });

  if (status.status !== 200) {
    throw Error('OWN_STATUS_UNAVAILABLE');
  }

  evidence.status = {
    state: status.scan.state,
    profile: status.scan.profile,
    digest: status.scan.digest,
    platform: status.scan.platform,
    checks: status.scan.checks,
    identifierCounts: status.scan.identifierCounts,
    configKeys: status.scan.configKeys,
  };
  const counts = { cve: 0, debianTemp: 0, debianDla: 0, invalid: 0 },
    bad = {
      safeRemediationFields: 0,
      packageNameGrammar: 0,
      installedVersionGrammar: 0,
      fixedVersionGrammar: 0,
      identifierKind: 0,
    },
    badIds = [];
  for (const [check, suffix] of [
    ['secret', 'results'],
    ['sbom', 'sbom'],
    ['vuln', 'vuln'],
  ]) {
    let cursor = 0,
      total = 0,
      pages = 0,
      first,
      firstProjected;
    const mismatch = new Set(),
      changedCoverageFields = new Set();
    do {
      const result = await get(`/${suffix}?cursor=${cursor}&limit=100`);
      evidence.statuses.push({ endpoint: check, page: pages, status: result.status });

      if (result.status !== 200) {
        throw Error('LEGACY_READ_UNAVAILABLE');
      }

      const current = check === 'secret' ? result.coverage : result.metadata,
        expected = status.scan.perCheck[check];

      if (!first) {
        first = metadata(current);
        evidence.checks[check] = {
          statusCoverage: metadata(expected),
          legacyCoverage: first,
          legacyEnvelopeKeys: result.envelopeKeys,
          statusPredicateFailures: predicates(expected),
          legacyPredicateFailures: predicates(current, check === 'sbom'),
        };
      }

      const a = coverage(expected),
        b = coverage(current, check === 'sbom');
      for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
        if (JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])) {
          mismatch.add(k);
        }
      }

      if (firstProjected) {
        for (const k of new Set([...Object.keys(firstProjected), ...Object.keys(b ?? {})])) {
          if (JSON.stringify(firstProjected[k]) !== JSON.stringify(b?.[k])) {
            changedCoverageFields.add(k);
          }
        }
      }

      firstProjected ??= b;
      pages++;
      total += result.rowCount ?? 0;
      for (const f of result.rows ?? []) {
        const flags = {
          safeRemediationFields: !safeRemediationFields(f),
          packageNameGrammar: !publicPackageName(f.packageName, f.ecosystem),
          installedVersionGrammar: !publicPackageVersion(f.installedVersion),
          fixedVersionGrammar: f.fixedVersion !== null && !publicPackageVersion(f.fixedVersion),
          identifierKind: publicVulnerabilityKind(f.cveId, f.ecosystem) === undefined,
        };
        for (const k of Object.keys(bad)) {
          if (flags[k]) {
            bad[k]++;
          }
        }

        if (
          Object.values(flags).some(Boolean) &&
          /^(?:CVE-\d{4}-\d{4,12}|TEMP-\d{7}-[A-F0-9]{6}|DLA-\d+-\d+)$/.test(f.cveId) &&
          badIds.length < 30
        ) {
          badIds.push({ publicId: f.cveId, failedFields: Object.keys(flags).filter((k) => flags[k]) });
        }

        const kind = publicVulnerabilityKind(f.cveId, f.ecosystem);

        if (kind === 'cve') {
          counts.cve++;
        } else if (kind === 'debian-temp') {
          counts.debianTemp++;
        } else if (kind === 'debian-dla') {
          counts.debianDla++;
        } else {
          counts.invalid++;
        }
      }
      cursor = result.nextCursor;

      if (cursor !== null && (!Number.isSafeInteger(cursor) || pages >= 10)) {
        throw Error('CURSOR_OR_PAGE_BOUND');
      }
    } while (cursor !== null);
    Object.assign(evidence.checks[check], {
      pages,
      totalRows: total,
      mismatchFields: [...mismatch],
      changedCoverageFields: [...changedCoverageFields],
    });
  }
  evidence.vulnerabilityChecks = {
    actualSourcePredicate: true,
    rows: counts.cve + counts.debianTemp + counts.debianDla + counts.invalid,
    identifierCounts: counts,
    savedIdentifierCountsMatch:
      JSON.stringify(status.scan.identifierCounts) ===
      JSON.stringify({ cve: counts.cve, debianTemp: counts.debianTemp, debianDla: counts.debianDla }),
    badCounts: bad,
    badPublicIds: badIds,
  };
  const ready = await get('/llm/readiness');
  evidence.statuses.push({ endpoint: 'readiness', status: ready.status, errorCode: ready.errorCode });
  evidence.phase = 'diagnostic-complete';
} catch (e) {
  evidence.phase = 'diagnostic-partial';
  evidence.failure = {
    name: e.name,
    code: ['OWN_STATUS_UNAVAILABLE', 'LEGACY_READ_UNAVAILABLE', 'CURSOR_OR_PAGE_BOUND'].includes(e.message)
      ? e.message
      : 'BOUNDED_DIAGNOSTIC_FAILURE',
  };
} finally {
  clearTimeout(timer);
  await context?.close();
  await writeFile(dir + 'evidence.json', JSON.stringify(evidence, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(evidence));
}
