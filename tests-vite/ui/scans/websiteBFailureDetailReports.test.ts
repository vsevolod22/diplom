import { afterEach, expect, it, vi } from 'vitest';
import {
  parseCurrentResults,
  parseCurrentSbom,
  parseCurrentStatus,
  parseCurrentVuln,
  parseScanStatus,
} from '@/shared/api/scans/scanTransport';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import type { ReportKind } from '@/shared/api/scans/reportView';

// Independent wire fixtures: no backend imports, live services, keys or scanner execution.
const id = '00000000-0000-4000-8000-000000000047';
const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
const checkedAt = '2026-11-02T00:00:00.000Z';
const details = [
  { reason: 'RESOURCE_LIMIT', stage: 'inspection' },
  { reason: 'RESOURCE_LIMIT', stage: 'archive', resource: 'expanded_bytes' },
  { reason: 'INTEGRITY_FAILED', stage: 'download' },
];
const failedSecret = {
  check: 'secret',
  coverage: 'image',
  outcome: 'failed',
  errorCode: 'SCAN_FAILED',
  scannerVersion: null,
  findingCount: null,
};
const checkedSecret = {
  check: 'secret',
  coverage: 'image',
  outcome: 'checked',
  errorCode: null,
  scannerVersion: '0.69.3',
  findingCount: 0,
};
const checkedSbom = {
  check: 'sbom',
  coverage: 'image',
  outcome: 'checked',
  componentCount: 1,
  scannerVersion: '0.69.3',
  checkedAt,
};
const checkedVuln = {
  check: 'vuln',
  coverage: 'image',
  outcome: 'checked',
  findingCount: 0,
  scannerVersion: '0.69.3',
  checkedAt,
};
function statusWire(check: 'secret' | 'sbom' | 'vuln', detail: unknown, checked = false) {
  const result = checked
    ? { secret: checkedSecret, sbom: checkedSbom, vuln: checkedVuln }[check]
    : check === 'secret'
      ? failedSecret
      : { check, coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED' };

  return {
    scanId: id,
    state: checked ? 'completed' : 'failed',
    digest,
    platform: 'linux/amd64',
    checks: [check],
    result: null,
    perCheck: { [check]: { ...result, failureDetail: detail } },
  };
}

function reportWire(kind: ReportKind, detail: unknown, checked = false): Record<string, unknown> {
  if (kind === 'secret') {
    return {
      findings: [],
      nextCursor: null,
      coverage: { ...(checked ? checkedSecret : failedSecret), failureDetail: detail },
    };
  }

  if (!checked) {
    return {
      outcome: 'failed',
      coverage: 'image',
      errorCode: 'SCAN_FAILED',
      ...(kind === 'sbom' ? { components: [] } : { findings: [] }),
      nextCursor: null,
      failureDetail: detail,
    };
  }

  return {
    outcome: 'checked',
    coverage: 'image',
    image,
    platform: 'linux/amd64',
    scannerVersion: '0.69.3',
    checkedAt,
    nextCursor: null,
    failureDetail: detail,
    ...(kind === 'sbom'
      ? {
          componentCount: 1,
          os: { name: 'alpine', version: '3.21' },
          components: [{ ecosystem: 'apk', name: 'fixture-package', version: '1.0' }],
        }
      : { findingCount: 0, findings: [] }),
  };
}

function reportMeta(kind: ReportKind, checked: boolean) {
  const total = checked ? (kind === 'sbom' ? 1 : 0) : null;

  return {
    version: 1,
    limit: 5,
    offset: 0,
    returnedCount: total ?? 0,
    totalCount: total,
    matchedCount: total,
    sort: kind === 'secret' ? 'ruleId:asc' : kind === 'sbom' ? 'name:asc' : 'severity:desc',
    filters:
      kind === 'secret'
        ? { ruleId: null, linePresence: null }
        : kind === 'sbom'
          ? { ecosystem: null, name: null }
          : { severity: null },
  };
}

function decodeReport(kind: ReportKind, value: unknown, view: boolean) {
  const query = view ? { view: 'report-v1' as const, limit: 5 as const } : undefined;

  if (kind === 'secret') {
    return parseCurrentResults(value, query);
  }

  if (kind === 'sbom') {
    return parseCurrentSbom(value, query);
  }

  return parseCurrentVuln(value, query);
}

function expectReportDetail(kind: ReportKind, parsed: unknown, detail: unknown) {
  if (kind === 'secret') {
    expect(parsed).toHaveProperty(
      'coverage',
      expect.arrayContaining([
        expect.objectContaining({ check: 'Secrets', status: 'failed', failureDetail: detail }),
      ]),
    );
  } else {
    expect(parsed).toMatchObject({ outcome: 'failed', failureDetail: detail });
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

for (const check of ['secret', 'sbom', 'vuln'] as const) {
  it.each(details)(
    `HTTP200 ${check} failed status perCheck retains strict detail and survives reload`,
    (detail) => {
      const wire = statusWire(check, detail);
      for (const decode of [parseCurrentStatus, parseScanStatus]) {
        const parsed = decode(JSON.parse(JSON.stringify(wire)));
        expect(parsed).toHaveProperty(`perCheck.${check}.failureDetail`, detail);
        expect(decode(JSON.parse(JSON.stringify(wire)))).toEqual(parsed);
      }
    },
  );
  it(`HTTP200 ${check} checked status cannot carry failureDetail`, () => {
    const wire = statusWire(check, details[0], true);
    const clean: Record<string, unknown> = { ...wire.perCheck[check] };
    delete clean.failureDetail;
    for (const decode of [parseCurrentStatus, parseScanStatus]) {
      expect(() => decode(wire)).toThrow();
      expect(() => decode({ ...wire, perCheck: { [check]: clean } })).not.toThrow();
    }
  });
}
for (const kind of ['secret', 'sbom', 'vuln'] as const) {
  for (const view of [false, true]) {
    const mode = view ? 'report-v1' : 'legacy';
    it.each(details)(
      `HTTP200 ${kind} ${mode} failed report accepts exact detail, reload unchanged`,
      (detail) => {
        const wire = { ...reportWire(kind, detail), ...(view ? { page: reportMeta(kind, false) } : {}) };
        const parsed = decodeReport(kind, JSON.parse(JSON.stringify(wire)), view);
        expectReportDetail(kind, parsed, detail);
        expect(decodeReport(kind, JSON.parse(JSON.stringify(wire)), view)).toEqual(parsed);
      },
    );
    it(`HTTP200 ${kind} ${mode} checked+detail rejected, rather than stripped`, () => {
      const wire: Record<string, unknown> = {
        ...reportWire(kind, details[0], true),
        ...(view ? { page: reportMeta(kind, true) } : {}),
      };
      expect(() => decodeReport(kind, wire, view)).toThrow();

      if (kind === 'secret') {
        const coverage = { ...(wire.coverage as Record<string, unknown>) };
        delete coverage.failureDetail;
        expect(() => decodeReport(kind, { ...wire, coverage }, view)).not.toThrow();
      } else {
        delete wire.failureDetail;
        expect(() => decodeReport(kind, wire, view)).not.toThrow();
      }
    });
  }
}
it('HTTP200 partial status preserves successful neighbors instead of rejecting the whole report', () => {
  const wire = {
    scanId: id,
    state: 'partial',
    digest,
    platform: 'linux/amd64',
    checks: ['secret', 'sbom', 'vuln'],
    result: null,
    perCheck: {
      secret: checkedSecret,
      sbom: {
        check: 'sbom',
        coverage: 'image',
        outcome: 'failed',
        errorCode: 'SCAN_FAILED',
        failureDetail: details[0],
      },
      vuln: checkedVuln,
    },
  };
  for (const decode of [parseCurrentStatus, parseScanStatus]) {
    const first = decode(wire),
      reload = decode(JSON.parse(JSON.stringify(wire)));
    expect(first).toMatchObject({
      state: 'partial',
      perCheck: {
        secret: checkedSecret,
        sbom: { outcome: 'failed', failureDetail: details[0] },
        vuln: checkedVuln,
      },
    });
    expect(reload).toEqual(first);
  }
});
it.each([
  null,
  { reason: 'READY', stage: 'inspection' },
  { reason: 'RESOURCE_LIMIT', stage: 'inspection', resource: null },
  { reason: 'SCANNER_FAILED', stage: 'scan', resource: 'layers' },
  { reason: 'SCANNER_FAILED', stage: 'scan', message: 'PRIVATE_UPSTREAM_MARKER' },
])('malformed HTTP200 detail fails closed in all status/report decoders: %j', (detail) => {
  expect(() => parseCurrentStatus(statusWire('secret', detail))).toThrow();
  expect(() => parseScanStatus(statusWire('secret', detail))).toThrow();
  for (const kind of ['secret', 'sbom', 'vuln'] as const) {
    for (const view of [false, true]) {
      const wire = { ...reportWire(kind, detail), ...(view ? { page: reportMeta(kind, false) } : {}) };
      expect(() => decodeReport(kind, wire, view)).toThrow();
    }
  }
});
it('real HTTP200 transport GET status/secret/SBOM/CVE in legacy and report-v1 retains detail across fresh reload transports', async () => {
  const requests: Array<{ path: string; method: string }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      requests.push({ path, method: init?.method ?? 'GET' });
      const url = new URL(path, 'https://fixture.invalid'),
        kind = url.pathname.endsWith('/results')
          ? 'secret'
          : url.pathname.endsWith('/sbom')
            ? 'sbom'
            : url.pathname.endsWith('/vuln')
              ? 'vuln'
              : null;
      const body = kind
        ? {
            ...reportWire(kind, details[0]),
            ...(url.searchParams.get('view') === 'report-v1' ? { page: reportMeta(kind, false) } : {}),
          }
        : statusWire('secret', details[0]);

      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  for (let reload = 0; reload < 2; reload++) {
    const transport = createAuthorizedScanTransport({
      subject: 'fixture-owner',
      currentSubject: () => 'fixture-owner',
    });
    expect(await transport.get(id)).toHaveProperty('perCheck.secret.failureDetail', details[0]);
    for (const view of [false, true]) {
      const query = view ? { view: 'report-v1' as const, limit: 5 as const } : undefined;
      expectReportDetail('secret', await transport.results(id, undefined, undefined, query), details[0]);
      expectReportDetail('sbom', await transport.sbom(id, undefined, undefined, query), details[0]);
      expectReportDetail('vuln', await transport.vuln(id, undefined, undefined, query), details[0]);
    }
  }
  expect(requests).toHaveLength(14);
  expect(requests.every((item) => item.method === 'GET')).toBe(true);
});
