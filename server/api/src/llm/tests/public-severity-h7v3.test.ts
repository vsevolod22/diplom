import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HttpException } from '@nestjs/common';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { OciResolver } from '../../oci/oci-resolver.js';
import { PublicImageScansService } from '../../scans/public-image-scans.service.js';
import { publicVulnerabilityFixture } from '../../scans/public-vulnerability.fixture.js';
import { parseVulnFindings } from '../../worker/vuln-findings.js';
import { validateArchiveReport } from '../../worker/archive-result-contract.js';
import { CURRENT_DB_POLICY, evaluateDbPolicy } from '../../worker/cve-db-policy.mjs';
import type { ArchiveScanReport } from '../../worker/archive-scan-worker.js';
import { ReportReader, type SafeFinding } from '../report-context.js';
import { safeHistoryFinding } from '../history-sources.js';
import { HistoryStore } from '../history-store.js';
import { reportBinding } from '../history-contract.js';
import { prepareOpenAiSummary } from '../openai-prepared-request.js';
import { selectPreparedSummary } from '../summary-context.js';
import { makeOpenAiPolicy } from './openai-core.fixture.js';

const identity = { subject: 'a'.repeat(32), scope: ['scan:read'] };
const unavailable = (error: unknown) =>
  error instanceof HttpException &&
  (error.getResponse() as { errorCode?: string }).errorCode === 'LLM_REPORT_UNAVAILABLE';

// Real temporary ledger -> real public projections -> real reader. No HTTP,
// registry lookup, scanner invocation, provider adapter or live store is used.
function fixture(report = publicVulnerabilityFixture()) {
  const directory = mkdtempSync(join(tmpdir(), 'public-severity-h7v3-'));
  const previous = process.env.SCAN_LEDGER_PATH;
  process.env.SCAN_LEDGER_PATH = join(directory, 'ledger.sqlite');
  const store = new LedgerStore(),
    ledger = store.ledger!;
  const scanId = ledger.enqueue({
    ...report.receipt,
    subject: identity.subject,
    idempotencyKey: 'h7v3-severity',
    scope: 'image',
    checks: '["vuln"]',
    cvePolicy: CURRENT_DB_POLICY,
  }).scanId;
  const job = ledger.claim()!;
  assert.equal(ledger.finishArchive(scanId, job.attempts, report, undefined, job.leaseToken), true);
  const scans = new PublicImageScansService(store, new OciResolver());
  const reader = new ReportReader(scans, true);

  return {
    directory,
    ledger,
    scans,
    reader,
    scanId,
    close() {
      store.onModuleDestroy();

      if (previous === undefined) {
        delete process.env.SCAN_LEDGER_PATH;
      } else {
        process.env.SCAN_LEDGER_PATH = previous;
      }

      rmSync(directory, { recursive: true, force: true });
    },
  };
}

function synthetic() {
  const report = publicVulnerabilityFixture();
  delete report.sbom;
  assert.ok(report.vuln?.outcome === 'checked');
  report.vuln.findings = report.vuln.findings.slice(0, 1);
  report.vuln.findings[0].severitySources = ['debian'];

  return report;
}

function changed(finding: SafeFinding, patch: Record<string, unknown>): SafeFinding {
  return { ...finding, ...patch } as SafeFinding;
}

test('h7v3 real ReportReader accepts public Debian severity and keeps history/OpenAI sources strict', (t) => {
  const f = fixture(synthetic());
  try {
    const report = f.reader.read(identity, f.scanId),
      finding = report.findings[0];
    assert.deepEqual(finding.severitySources, ['debian']);
    assert.equal(safeHistoryFinding(finding), true);
    const policy = makeOpenAiPolicy({ requestBytes: 262144 });
    assert.ok(prepareOpenAiSummary(report, policy).hash);
    const original = f.scans.vuln.bind(f.scans);
    let patch: Record<string, unknown> = {};
    t.mock.method(f.scans, 'vuln', (...args: Parameters<typeof original>) => {
      const page = original(...args);

      return { ...page, findings: page.findings.map((row) => ({ ...row, ...patch })) };
    });
    for (const severitySources of [[], ['not-a-source'], ['DEBIAN'], ['https://example.invalid']]) {
      patch = { severitySources };
      assert.throws(
        () => f.reader.read(identity, f.scanId),
        unavailable,
        `reader rejects ${JSON.stringify(severitySources)}`,
      );
      assert.equal(safeHistoryFinding(changed(finding, patch)), false);
      assert.throws(() => prepareOpenAiSummary({ ...report, findings: [changed(finding, patch)] }, policy));
    }
    patch = {};
    assert.deepEqual(f.reader.read(identity, f.scanId).findings, report.findings);
    // Assessments have a different finite vocabulary: public top-level source
    // admission must never broaden advisory assessment authorities.
    const withAssessment = changed(finding, {
      advisoryState: 'available',
      conflictState: 'none',
      conflicts: [],
      limitations: [],
      assessments: [{ source: 'nvd', severity: 'HIGH', fixedVersionReported: false, cvss: null }],
    });
    assert.equal(safeHistoryFinding(withAssessment), true);
    for (const source of ['debian', 'not-a-source']) {
      assert.equal(
        safeHistoryFinding(
          changed(withAssessment, {
            assessments: [{ source, severity: 'HIGH', fixedVersionReported: false, cvss: null }],
          }),
        ),
        false,
      );
    }
    const raw = synthetic().vuln;
    assert.ok(raw?.outcome === 'checked' && raw.findings[0].advisory);
    const advisory = structuredClone(raw.findings[0].advisory);
    assert.ok(advisory.assessments.length);
    for (const source of ['debian', 'not-a-source']) {
      advisory.assessments[0].source = source as (typeof advisory.assessments)[0]['source'];
      patch = { advisory };
      assert.throws(() => f.reader.read(identity, f.scanId));
    }
    // Legacy CVE/npm still permits nvd and rejects public-only Debian, even when
    // the same otherwise-valid safe finding is supplied.
    const legacy: Record<string, unknown> = { ...finding, ecosystem: 'npm', severitySources: ['nvd'] };
    delete legacy.identifierKind;
    delete legacy.packageName;
    delete legacy.installedVersion;
    delete legacy.fixedVersion;
    assert.equal(safeHistoryFinding(legacy), true);
    assert.equal(safeHistoryFinding({ ...legacy, severitySources: ['debian'] }), false);
  } finally {
    f.close();
  }
});

test('h7v3 repeated severity sources cannot enter actual ledger or history/OpenAI preparation', () => {
  const f = fixture(synthetic());
  try {
    const report = f.reader.read(identity, f.scanId),
      finding = report.findings[0];
    const invalid = changed(finding, { severitySources: ['debian', 'debian'] });
    assert.equal(safeHistoryFinding(invalid), false);
    assert.throws(() => prepareOpenAiSummary({ ...report, findings: [invalid] }, makeOpenAiPolicy()));
    const valid = synthetic(),
      malformed = structuredClone(valid);
    assert.ok(malformed.vuln?.outcome === 'checked');
    malformed.vuln.findings[0].severitySources = ['debian', 'debian'];
    assert.throws(() => validateArchiveReport(malformed, ['vuln']));
    const scanId = f.ledger.enqueue({
      ...valid.receipt,
      subject: identity.subject,
      idempotencyKey: 'repeated-sources',
      scope: 'image',
      checks: '["vuln"]',
      cvePolicy: CURRENT_DB_POLICY,
    }).scanId;
    const job = f.ledger.claim()!;
    assert.throws(() => f.ledger.finishArchive(scanId, job.attempts, malformed, undefined, job.leaseToken));
    assert.equal(f.ledger.archiveResult(scanId, identity.subject), undefined);
    assert.equal(f.ledger.state(scanId, identity.subject), 'running');
    assert.equal(f.ledger.finishArchive(scanId, job.attempts, valid, undefined, job.leaseToken), true);
    assert.deepEqual(f.reader.read(identity, scanId).findings[0].severitySources, ['debian']);
  } finally {
    f.close();
  }
});

test('h7v3 actual legacy reader retains advisory vocabulary rather than public severity sources', (t) => {
  const f = fixture(synthetic());
  try {
    const originalStatus = f.scans.status.bind(f.scans),
      originalVuln = f.scans.vuln.bind(f.scans);
    t.mock.method(f.scans, 'status', (...args: Parameters<typeof originalStatus>) => {
      const status = { ...originalStatus(...args) };
      delete status.profile;

      return status;
    });
    let sources = ['nvd'];
    t.mock.method(f.scans, 'vuln', (...args: Parameters<typeof originalVuln>) => {
      const page = originalVuln(...args);

      return {
        ...page,
        findings: page.findings.map((row) => ({ ...row, ecosystem: 'npm', severitySources: sources })),
      };
    });
    const legacy = f.reader.read(identity, f.scanId);
    assert.equal(legacy.profile, undefined);
    assert.equal(safeHistoryFinding(legacy.findings[0]), true);
    assert.ok(prepareOpenAiSummary(legacy, makeOpenAiPolicy()).hash);
    for (const invalid of [['debian'], ['not-a-source'], []]) {
      sources = invalid;
      assert.throws(() => f.reader.read(identity, f.scanId), unavailable);
    }
  } finally {
    f.close();
  }
});

const replayDirectory = process.env.NODE_DLA_REPLAY_DIR;
test(
  'h7v3 saved full440 replay crosses actual paged ReportReader then safeHistory and OpenAI preparation',
  { skip: !replayDirectory },
  (t) => {
    const bytes = readFileSync(join(replayDirectory!, 'scanner.private.json'));
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      '69277afee2131f161651203864d1a776e336e9029d20e6b011f600d8fc003c22',
    );
    const reduced = JSON.parse(readFileSync(join(replayDirectory!, 'reduced-public-fixture.json'), 'utf8'));
    const findings = parseVulnFindings(
      JSON.parse(bytes.toString('utf8')),
      reduced.image,
      'linux/amd64',
      reduced.binding,
    );
    assert.equal(findings.length, 440);
    const inputDebian = findings.filter((row) => row.severitySources.includes('debian')).length;
    assert.equal(inputDebian, 75, 'hash-pinned replay retains every Debian severity-source row');
    const report: ArchiveScanReport = {
      ...publicVulnerabilityFixture(),
      receipt: reduced.binding.receipt,
      scannerVersion: reduced.scannerVersion,
      vuln: {
        outcome: 'checked',
        findings,
        db: reduced.dbIdentity,
        dbPolicy: evaluateDbPolicy(reduced.dbIdentity, CURRENT_DB_POLICY, Date.now())!,
        os: { outcome: 'checked' },
        node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' },
      },
    };
    delete report.sbom;
    const f = fixture(report);
    try {
      const offsets: string[] = [],
        original = f.scans.vuln.bind(f.scans);
      t.mock.method(f.scans, 'vuln', (...args: Parameters<typeof original>) => {
        offsets.push(String(args[2]));

        return original(...args);
      });
      const full = f.reader.read(identity, f.scanId);
      assert.deepEqual(offsets, ['0', '100', '200', '300', '400']);
      assert.equal(full.findingCount, 440);
      assert.deepEqual(full.identifierCounts, { cve: 431, debianTemp: 6, debianDla: 3 });
      assert.equal(
        full.findings.filter(
          (row) => Array.isArray(row.severitySources) && row.severitySources.includes('debian'),
        ).length,
        inputDebian,
      );
      assert.ok(full.findings.every(safeHistoryFinding));
      assert.equal(
        full.findings
          .map((row) => row.findingId)
          .sort()
          .join(',') ===
          findings
            .map((row) => row.findingId)
            .sort()
            .join(','),
        true,
        'all saved identities preserved; raw identity list intentionally omitted from failure output',
      );
      const policy = makeOpenAiPolicy({ requestBytes: 262144 });
      const selected = selectPreparedSummary(full, policy.findings, policy.inputTokens, (report) =>
        prepareOpenAiSummary(report, policy),
      );
      const prepared = JSON.parse(JSON.parse(selected.prepared.body).messages[1].content);
      assert.equal(prepared.findingCount, 440);
      assert.deepEqual(prepared.identifierCounts, full.identifierCounts);
      assert.ok(selected.report.findings.every(safeHistoryFinding));
      assert.ok(selected.report.findings.some((row) => row.identifierKind === 'debian-dla'));
      // All public source variants traverse OpenAI's strict report preflight, even
      // if the bounded production selection omits that particular optional row.
      for (const source of new Set(
        full.findings.flatMap((row) => (Array.isArray(row.severitySources) ? row.severitySources : [])),
      )) {
        const finding = full.findings.find(
          (row) => Array.isArray(row.severitySources) && row.severitySources.includes(source),
        )!;
        assert.ok(prepareOpenAiSummary({ ...full, findings: [finding] }, policy).hash);
      }
      const historyPath = join(f.directory, 'llm-history.sqlite');
      const history = new HistoryStore(historyPath, true);
      const source = full.findings.find(
        (row) => Array.isArray(row.severitySources) && row.severitySources.includes('debian'),
      )!;
      try {
        const head = history.snapshot(identity.subject, f.scanId);
        history.decision(identity.subject, f.scanId, head.epoch, head.revision, {
          id: randomUUID(),
          mutationId: randomUUID(),
          kind: 'user-decision',
          text: 'Проверить применимость исправления вручную.',
          report: reportBinding(full),
          sources: [{ ...reportBinding(full), finding: source }],
        });
      } finally {
        history.close();
      }
      const reopened = new HistoryStore(historyPath);
      try {
        const retained = reopened.readSnapshot(identity.subject, f.scanId).decisions[0].sources[0].finding;
        assert.equal(
          JSON.stringify(retained) === JSON.stringify(source),
          true,
          'retained source unchanged; raw finding omitted',
        );
        assert.equal(safeHistoryFinding(retained), true);
      } finally {
        reopened.close();
      }
      assert.equal(
        JSON.stringify(f.reader.read(identity, f.scanId)) === JSON.stringify(full),
        true,
        'fresh reader path retains full report identity; raw report omitted',
      );
      assert.throws(
        () => f.reader.read({ ...identity, subject: 'b'.repeat(32) }, f.scanId),
        (error: unknown) => error instanceof HttpException && error.getStatus() === 404,
      );
    } finally {
      f.close();
    }
  },
);
