import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { NestFactory } from '@nestjs/core';
import { HttpException } from '@nestjs/common';
import { AuthStore } from '../../auth/auth.store.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { PublicImageModule } from '../../oci/public-image.module.js';
import { PublicImageScansService } from '../../scans/public-image-scans.service.js';
import { ScansService } from '../../scans/scans.service.js';
import { HistoryRuntime } from '../history-runtime.js';
import { LlmRuntime } from '../llm.service.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { ReportReader } from '../report-context.js';
import { vuln } from './fixtures.js';
import { completedLegacyFourCheckFixture } from './legacy-summary.fixture.js';

test('legacy fixture: real completed four-check collection in PublicImageModule stays immutable, complete and unlabelled', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'legacy-summary-collection-'));
  const env = {
    AUTH_DB_PATH: join(directory, 'auth.sqlite'),
    SCAN_LEDGER_PATH: join(directory, 'ledger.sqlite'),
  };
  const previous = Object.keys(env).map((key) => process.env[key]);
  Object.assign(process.env, env);
  const app = await NestFactory.create(PublicImageModule, { logger: false });
  let db: Database.Database | undefined;
  try {
    const dependencies = [
      t.mock.method(app.get(LlmRuntime), 'policy', () => assert.fail('collection does not inspect policy')),
      t.mock.method(app.get(LlmRuntime), 'provider', () =>
        assert.fail('collection never constructs a provider'),
      ),
      t.mock.method(app.get(LlmRuntime), 'credentialStatus', () =>
        assert.fail('collection never reads credentials'),
      ),
      t.mock.method(app.get(LlmQuotaRuntime), 'ledger', () => assert.fail('collection never opens quota')),
      t.mock.method(app.get(HistoryRuntime), 'summaryStore', () =>
        assert.fail('collection never opens summary storage'),
      ),
      t.mock.method(app.get(HistoryRuntime), 'store', () =>
        assert.fail('collection never opens chat storage'),
      ),
    ];
    assert.ok(app.get(ScansService) instanceof PublicImageScansService);
    const owner = await app
      .get(AuthStore)
      .register('legacy-four-check@example.invalid', 'synthetic-fixture-only-1234');
    assert.ok(owner);
    const identity = { subject: owner.id, scope: ['scan:read'] };
    const ledger = app.get(LedgerStore).ledger!;
    const fixture = completedLegacyFourCheckFixture(),
      before = structuredClone(fixture);
    assert.ok(
      Object.isFrozen(fixture) &&
        Object.isFrozen(fixture.outcomes) &&
        Object.isFrozen(fixture.config.findings),
    );
    const id = ledger.enqueue({
      ...fixture.target,
      subject: owner.id,
      idempotencyKey: 'genuine-legacy-four-check',
    }).scanId;
    const job = ledger.claim()!;
    assert.equal(job.scanId, id);
    assert.equal(job.executionProfile, undefined);
    assert.equal(
      ledger.finishCombined(id, job.attempts, fixture.outcomes, fixture.config, job.leaseToken),
      true,
    );
    assert.deepEqual(
      fixture,
      before,
      'publication cannot rewrite the immutable fixture into another profile',
    );
    db = new Database(env.SCAN_LEDGER_PATH, { readonly: true });
    assert.deepEqual(
      db.prepare('SELECT state,checks FROM scans WHERE id=? AND subject=?').get(id, owner.id),
      {
        state: 'completed',
        checks: fixture.target.checks,
      },
    );
    assert.equal(db.prepare('SELECT scan_id FROM scan_archive_results WHERE scan_id=?').get(id), undefined);
    assert.equal(
      db.prepare('SELECT scan_id FROM scan_execution_profiles WHERE scan_id=?').get(id),
      undefined,
    );
    assert.equal(ledger.archiveResult(id, owner.id), undefined);
    assert.equal(ledger.executionProfile(id), undefined);
    assert.equal(
      ledger.pinnedTarget(id, owner.id)?.repository,
      'library/alpine',
      'genuine legacy target, not a public-target stand-in',
    );
    const status = app.get(ScansService).status(identity, id);
    assert.equal(status.state, 'completed');
    assert.equal(Object.hasOwn(status, 'profile'), false);
    const reader = app.get(ReportReader),
      report = reader.read(identity, id),
      again = reader.read(identity, id);
    assert.deepEqual(again, report);
    assert.equal(report.state, 'completed');
    assert.deepEqual(report.requestedChecks, ['secret', 'sbom', 'vuln', 'config']);
    assert.equal(report.findingCount, 6);
    assert.equal(report.findings.length, 6);
    assert.deepEqual(
      report.findings.map((f) => f.findingId),
      [
        'secret-0-1',
        'secret-0-2',
        ...[0, 1, 2].map((n) => vuln(n).findingId),
        fixture.config.findings[0].findingId,
      ].sort(),
    );
    assert.equal(report.findings.filter((f) => f.check === 'secret').length, 2);
    assert.equal(report.findings.filter((f) => f.check === 'vuln').length, 3);
    assert.equal(report.findings.filter((f) => f.check === 'config').length, 1);
    for (const check of report.requestedChecks) {
      assert.equal((report.coverage[check] as { outcome: string }).outcome, 'checked');
    }
    assert.equal((report.coverage.sbom as { componentCount: number }).componentCount, 2);
    assert.equal(
      report.omittedEvidence,
      'All free text, URLs, credentials, env, package strings and raw output excluded',
    );
    for (const key of ['profile', 'findingCounts', 'identifierCounts', 'contextSelection']) {
      assert.equal(Object.hasOwn(report, key), false, key);
    }
    for (const f of report.findings.filter((f) => f.check === 'vuln')) {
      for (const key of ['packageName', 'installedVersion', 'fixedVersion', 'identifierKind']) {
        assert.equal(Object.hasOwn(f, key), false, key);
      }
    }
    assert.ok(
      Object.isFrozen(report) && Object.isFrozen(report.findings) && report.findings.every(Object.isFrozen),
    );
    assert.throws(
      () => reader.read({ subject: 'b'.repeat(32), scope: ['scan:read'] }, id),
      (error) => error instanceof HttpException && error.getStatus() === 404,
    );
    for (const dependency of dependencies) {
      assert.equal(dependency.mock.callCount(), 0);
    }
    assert.deepEqual(fixture, before);
    // Generation/recovery assertions live in the separate summary HTTP regression.
  } finally {
    db?.close();
    await app.close();
    Object.keys(env).forEach((key, index) => {
      if (previous[index] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[index];
      }
    });
    rmSync(directory, { recursive: true, force: true });
  }
});
