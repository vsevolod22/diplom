import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { ReportReader } from '../report-context.js';

const scanId = '00000000-0000-4000-8000-000000000016';
const owner = 'a'.repeat(32);
const digest = `sha256:${'b'.repeat(64)}`;
const identity = { subject: owner, scope: ['scan:read'] };
const finding = {
  findingId: 'secret-0-1',
  ruleId: 'rule-0123456789abcdef',
  line: 1,
  evidenceRef: 'result-0-secret-1',
};
const coverage = {
  outcome: 'checked',
  coverage: 'image',
  findingCount: 1,
  scannerVersion: '0.69.3',
  checkedAt: '2026-01-02T00:00:00.000Z',
};
const baseStatus = (createdAt?: string) => ({
  scanId,
  digest,
  platform: 'linux/amd64',
  state: 'completed',
  checks: ['secret'],
  ...(createdAt === undefined ? {} : { createdAt }),
  perCheck: { secret: { check: 'secret', ...coverage } },
});

test('reportVersion ignores top-level queue createdAt but still changes with semantic report data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'report-version-'));
  const path = join(dir, 'ledger.sqlite');
  const db = new Database(path);
  try {
    db.exec(`CREATE TABLE scans(id TEXT PRIMARY KEY, subject TEXT NOT NULL, digest TEXT NOT NULL,
      platform TEXT NOT NULL, state TEXT NOT NULL, scope TEXT NOT NULL, checks TEXT NOT NULL, terminal_at TEXT);
      CREATE TABLE outbox(scan_id TEXT PRIMARY KEY, attempts INTEGER NOT NULL, delivered_at TEXT);`);
    db.prepare('INSERT INTO scans VALUES(?,?,?,?,?,?,?,?)').run(
      scanId,
      owner,
      digest,
      'linux/amd64',
      'completed',
      'image',
      JSON.stringify(['secret']),
      '2026-01-02T00:00:00.000Z',
    );
    db.prepare('INSERT INTO outbox VALUES(?,?,?)').run(scanId, 1, null);
  } finally {
    db.close();
  }
  process.env.SCAN_LEDGER_PATH = path;
  try {
    let currentStatus = baseStatus();
    let currentLine = finding.line;
    const scans = {
      status: () => currentStatus,
      results: () => ({ coverage, findings: [{ ...finding, line: currentLine }], nextCursor: null }),
      vuln: () => assert.fail('secret-only report must not request vuln pages'),
      sbom: () => assert.fail('secret-only report must not request sbom pages'),
    };
    const reader = new ReportReader(scans as never);
    const legacy = reader.read(identity, scanId);
    assert.equal(legacy.reportVersion.length, 64);

    const statusWithCreatedAt = baseStatus('2026-12-15T10:05:44.000Z');
    const original = structuredClone(statusWithCreatedAt);
    currentStatus = statusWithCreatedAt;
    const withCreatedAt = reader.read(identity, scanId);
    assert.equal(
      withCreatedAt.reportVersion,
      legacy.reportVersion,
      'queue createdAt must not change an existing report binding',
    );
    assert.deepEqual(statusWithCreatedAt, original, 'hashing must not mutate the original status object');
    currentStatus = baseStatus('2026-12-16T11:00:00.000Z');
    assert.equal(
      reader.read(identity, scanId).reportVersion,
      legacy.reportVersion,
      'a later queue timestamp cannot rebind the same report',
    );

    currentStatus = statusWithCreatedAt;
    currentLine = 2;
    const changedFinding = reader.read(identity, scanId);
    assert.notEqual(
      changedFinding.reportVersion,
      legacy.reportVersion,
      'semantic finding changes must still change reportVersion',
    );
    currentLine = finding.line;
    currentStatus = { ...baseStatus('2026-12-15T10:05:44.000Z'), state: 'partial' };
    const partialDb = new Database(path);
    try {
      partialDb.prepare('UPDATE scans SET state=? WHERE id=?').run('partial', scanId);
    } finally {
      partialDb.close();
    }
    assert.notEqual(
      reader.read(identity, scanId).reportVersion,
      legacy.reportVersion,
      'semantic status changes must still change reportVersion',
    );
  } finally {
    delete process.env.SCAN_LEDGER_PATH;
    rmSync(dir, { recursive: true, force: true });
  }
});
