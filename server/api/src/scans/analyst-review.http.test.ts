import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NestFactory } from '@nestjs/core';
import { LedgerStore } from '../ledger/ledger-store.js';
import type { ScanLedger } from '../ledger/ledger.js';
import { ScansModule } from './scans.module.js';

// The dev origin is only a request header; all requests go to the test server.
const origin = 'http://127.0.0.1:8080';
function makeFinding(cveId: string, severity: 'LOW' | 'HIGH') {
  const provenanceRef = `target-${'a'.repeat(64)}`;
  const packageName = 'fixture-package';
  const installedVersion = '1.0-r0';

  return {
    findingId: `vuln-${createHash('sha256')
      .update(JSON.stringify(['apk', provenanceRef, cveId, packageName, installedVersion]))
      .digest('hex')}`,
    cveId,
    provenanceRef,
    packageName,
    installedVersion,
    ecosystem: 'apk' as const,
    fixedVersion: null,
    severity,
    severitySources: ['unknown'],
  };
}

const finding = makeFinding('CVE-2026-0001', 'LOW');
const otherFinding = makeFinding('CVE-2026-0002', 'HIGH');

function saveReport(ledger: ScanLedger, subject: string, marker: 'a' | 'b' | 'c') {
  const target = {
    registry: 'registry-1.docker.io',
    repository: 'library/alpine',
    digest: `sha256:${marker.repeat(64)}` as const,
    platform: 'linux/amd64',
  };
  const image = `${target.registry}/${target.repository}@${target.digest}`;
  const { scanId } = ledger.enqueue({
    ...target,
    subject,
    idempotencyKey: marker,
    scope: 'image',
    checks: '["vuln"]',
  });
  const job = ledger.claim();
  assert.ok(job);
  assert.equal(job.scanId, scanId);
  assert.equal(
    ledger.finishCombined(
      scanId,
      job.attempts,
      [
        {
          check: 'vuln',
          outcome: 'checked',
          image,
          scannerVersion: '0.69.3',
          findings: [finding, otherFinding],
        },
      ],
      undefined,
      job.leaseToken,
    ),
    true,
  );

  return scanId;
}

type Decision = { decision: 'track' | 'exception'; reason: string; reviewOn: string };
type ReviewWrite = Decision & { snapshotKey: string; expectedRevision: number };
type HistoryEntry = Decision & { revision: number; recordedAt: number };
type ReviewTarget = {
  scanId: string;
  findingId: string;
  digest: string;
  platform: string;
  checkedAt: string;
  snapshotKey: string;
};
type Review = {
  target: ReviewTarget;
  evaluatedAt: number;
  revision: number;
  state: 'unreviewed' | 'current' | 'due';
  history: HistoryEntry[];
};
type VulnReport = {
  outcome: string;
  image: string;
  platform: string;
  checkedAt: string;
  findings: Array<typeof finding>;
  analystReviewKeys?: Record<string, string>;
};

function reviewOnIn(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

test(
  'browser analyst reviews are owner- and snapshot-scoped, append-only, and leave the CVE report unchanged',
  { timeout: 15_000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'analyst-review-http-'));
    const env = {
      AUTH_DB_PATH: join(dir, 'auth.sqlite'),
      SCAN_LEDGER_PATH: join(dir, 'ledger.sqlite'),
      AUTH_ORIGIN: origin,
      AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
      SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
      SCAN_ANALYST_REVIEWS_ENABLED: 'true',
    };
    const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);
    Object.assign(process.env, env);
    t.after(() => {
      for (const [key, value] of previous) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    });

    const app = await NestFactory.create(ScansModule, { logger: false, abortOnError: false });
    try {
      await app.listen(0, '127.0.0.1');
      const { port } = app.getHttpServer().address() as { port: number };
      const base = `http://127.0.0.1:${port}/api/v1`;

      function request(path: string, cookie?: string, body?: unknown, requestOrigin = origin) {
        const headers = new Headers();

        if (cookie) {
          headers.set('cookie', cookie);
        }

        if (body !== undefined) {
          headers.set('origin', requestOrigin);
          headers.set('content-type', 'application/json');
        }

        return fetch(`${base}${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(5_000),
        });
      }

      async function register(email: string) {
        const response = await request('/auth/register', undefined, {
          email,
          password: 'synthetic-review-password',
        });
        assert.equal(response.status, 201);
        const cookie = response.headers.get('set-cookie')?.split(';')[0];
        assert.ok(cookie);
        const { id } = (await response.json()) as { id: string };
        assert.ok(id);

        return { id, cookie };
      }

      async function browserResponse(
        path: string,
        status: number | readonly number[],
        cookie?: string,
        update?: ReviewWrite,
        requestOrigin = origin,
      ) {
        const response = await request(path, cookie, update, requestOrigin);
        const body = await response.text();
        const expected = typeof status === 'number' ? [status] : status;
        assert.ok(
          expected.includes(response.status),
          `${update ? 'POST' : 'GET'} ${path}: expected ${expected.join(' or ')}, got ${response.status}: ${body}`,
        );
        assert.equal(response.headers.get('cache-control'), 'no-store', path);

        return {
          body,
          contentType: response.headers.get('content-type'),
          contentLength: response.headers.get('content-length'),
        };
      }

      async function readSnapshot(scanId: string, cookie: string) {
        const scanPath = `/browser/scans/${scanId}`;
        const status = await browserResponse(scanPath, 200, cookie);
        assert.equal((JSON.parse(status.body) as { state: string }).state, 'completed');
        const reportPath = `${scanPath}/vuln`;
        const { body: reportBody } = await browserResponse(reportPath, 200, cookie);
        const report = JSON.parse(reportBody) as VulnReport;
        assert.equal(report.outcome, 'checked');
        assert.deepEqual(report.findings, [finding, otherFinding]);
        assert.equal(Object.hasOwn(report, 'analystReviewKeys'), false);
        const digest = report.image.slice(report.image.lastIndexOf('@') + 1);
        assert.match(digest, /^sha256:[a-f0-9]{64}$/);
        assert.match(report.checkedAt, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
        // A legacy SQLite timestamp is UTC. The review target, not the CVE report, normalizes it.
        const checkedAt = new Date(`${report.checkedAt.replace(' ', 'T')}Z`).toISOString();
        const viewPath = `${reportPath}?view=report-v1`;
        const { body: viewBody } = await browserResponse(viewPath, 200, cookie);
        const view = JSON.parse(viewBody) as VulnReport;
        assert.equal(view.outcome, 'checked');
        assert.deepEqual(view.findings, [otherFinding, finding]);
        assert.equal(view.checkedAt, report.checkedAt);
        const { findingId } = report.findings[0];

        return {
          scanPath,
          reportPath,
          reportBody,
          viewPath,
          viewBody,
          view,
          reviewPath: `${reportPath}/${findingId}/review`,
          target: { scanId, findingId, digest, platform: report.platform, checkedAt },
        };
      }

      async function assertReportUnchanged(
        snapshot: Awaited<ReturnType<typeof readSnapshot>>,
        cookie: string,
      ) {
        assert.equal(
          (await browserResponse(snapshot.reportPath, 200, cookie)).body,
          snapshot.reportBody,
          'legacy CVE report changed',
        );
        assert.equal(
          (await browserResponse(snapshot.viewPath, 200, cookie)).body,
          snapshot.viewBody,
          'report-v1 CVE report changed',
        );
      }

      const startedAt = Date.now();
      function assertEpochMs(value: number, field: string) {
        assert.ok(
          Number.isSafeInteger(value) && value >= startedAt && value <= Date.now(),
          `${field}: expected epoch milliseconds, got ${value}`,
        );
      }

      async function reviewResponse(path: string, cookie: string, update?: ReviewWrite) {
        const { body } = await browserResponse(path, update ? [200, 201] : 200, cookie, update);

        return JSON.parse(body) as Review;
      }

      function assertReview(
        review: Review,
        target: ReviewTarget,
        state: Review['state'],
        history: HistoryEntry[],
      ) {
        const { evaluatedAt, ...persisted } = review;
        assertEpochMs(evaluatedAt, 'evaluatedAt');
        assert.deepEqual(
          { ...persisted, history: [...persisted.history].sort((a, b) => a.revision - b.revision) },
          { target, revision: history.length, state, history },
        );
      }

      async function expectUnreviewed(
        snapshot: Awaited<ReturnType<typeof readSnapshot>>,
        cookie: string,
        findingId = snapshot.target.findingId,
      ) {
        const review = await reviewResponse(`${snapshot.reportPath}/${findingId}/review`, cookie);
        const { snapshotKey } = review.target;
        assert.ok(typeof snapshotKey === 'string' && snapshotKey.length > 0);
        const target = { ...snapshot.target, findingId, snapshotKey };
        assertReview(review, target, 'unreviewed', []);
        assert.equal(
          snapshot.view.analystReviewKeys?.[findingId],
          snapshotKey,
          'report-v1 key must match review GET',
        );

        return target;
      }

      function expectedEntry(review: Review, revision: number, decision: Decision) {
        const entry = review.history.find((item) => item.revision === revision);
        assert.ok(entry, `missing history revision ${revision}`);
        assertEpochMs(entry.recordedAt, `revision ${revision} recordedAt`);

        return { ...decision, revision, recordedAt: entry.recordedAt };
      }

      const alice = await register('alice@example.invalid');
      const bob = await register('bob@example.invalid');
      const ledger = app.get(LedgerStore).ledger;
      assert.ok(ledger);
      // Keep the finding identical across digests so it cannot identify the snapshot on its own.
      const first = await readSnapshot(saveReport(ledger, alice.id, 'a'), alice.cookie);
      const second = await readSnapshot(saveReport(ledger, alice.id, 'b'), alice.cookie);
      const other = await readSnapshot(saveReport(ledger, bob.id, 'c'), bob.cookie);
      assert.notEqual(first.target.digest, second.target.digest);
      const target = await expectUnreviewed(first, alice.cookie);
      const otherFindingTarget = await expectUnreviewed(first, alice.cookie, otherFinding.findingId);
      assert.notEqual(target.snapshotKey, otherFindingTarget.snapshotKey);
      assert.deepEqual(first.view.analystReviewKeys, {
        [target.findingId]: target.snapshotKey,
        [otherFindingTarget.findingId]: otherFindingTarget.snapshotKey,
      });
      const filteredPath = `${first.viewPath}&severity=LOW`;
      const { body: filteredBody } = await browserResponse(filteredPath, 200, alice.cookie);
      const filtered = JSON.parse(filteredBody) as VulnReport;
      assert.deepEqual(filtered.findings, [finding]);
      assert.deepEqual(filtered.analystReviewKeys, { [target.findingId]: target.snapshotKey });

      const secondTarget = await expectUnreviewed(second, alice.cookie);
      assert.notEqual(target.snapshotKey, secondTarget.snapshotKey);

      const exception: Decision = {
        decision: 'exception',
        reason: 'Temporary exception while the upgrade is scheduled',
        reviewOn: reviewOnIn(7),
      };
      const initialWrite = { ...exception, snapshotKey: target.snapshotKey, expectedRevision: 0 };
      const firstReview = await reviewResponse(first.reviewPath, alice.cookie, initialWrite);
      const firstEntry = expectedEntry(firstReview, 1, exception);
      assertReview(firstReview, target, 'current', [firstEntry]);
      assertReview(await reviewResponse(first.reviewPath, alice.cookie), target, 'current', [firstEntry]);
      await assertReportUnchanged(first, alice.cookie);

      const track: Decision = {
        decision: 'track',
        reason: 'Track the upgrade in the next maintenance window',
        reviewOn: reviewOnIn(14),
      };
      const nextWrite = { ...track, snapshotKey: target.snapshotKey, expectedRevision: 1 };
      const nextReview = await reviewResponse(first.reviewPath, alice.cookie, nextWrite);
      const history = [firstEntry, expectedEntry(nextReview, 2, track)];
      assertReview(nextReview, target, 'current', history);

      await browserResponse(first.reviewPath, 409, alice.cookie, {
        ...nextWrite,
        reason: 'Stale review revision',
      });
      await browserResponse(second.reviewPath, 409, alice.cookie, initialWrite);
      assert.deepEqual(await expectUnreviewed(second, alice.cookie), secondTarget);

      const missingScan = `/browser/scans/${randomUUID()}/vuln/${finding.findingId}/review`;
      const missingFinding = `${first.scanPath}/vuln/vuln-${'0'.repeat(64)}/review`;
      const freshWrite = { ...nextWrite, expectedRevision: 2 };
      const badOrigin = await browserResponse(
        first.reviewPath,
        403,
        alice.cookie,
        freshWrite,
        'https://other.example.invalid',
      );
      assert.deepEqual(JSON.parse(badOrigin.body), { errorCode: 'INVALID_ORIGIN' });
      assertReview(await reviewResponse(first.reviewPath, alice.cookie), target, 'current', history);

      for (const update of [undefined, freshWrite]) {
        const foreign = await browserResponse(first.reviewPath, 404, bob.cookie, update);
        const absent = await browserResponse(missingScan, 404, bob.cookie, update);
        assert.deepEqual(
          foreign,
          absent,
          `${update ? 'POST' : 'GET'} must not distinguish foreign and absent scans`,
        );
        await browserResponse(missingFinding, 404, alice.cookie, update);
        const guest = await browserResponse(first.reviewPath, 401, undefined, update);
        assert.deepEqual(JSON.parse(guest.body), { errorCode: 'UNAUTHORIZED' });
      }
      assertReview(await reviewResponse(first.reviewPath, alice.cookie), target, 'current', history);
      await assertReportUnchanged(first, alice.cookie);
      assert.equal((await browserResponse(filteredPath, 200, alice.cookie)).body, filteredBody);

      assert.equal((await request('/auth/logout', alice.cookie, {})).status, 204);
      for (const update of [undefined, freshWrite]) {
        const revoked = await browserResponse(first.reviewPath, 401, alice.cookie, update);
        assert.deepEqual(JSON.parse(revoked.body), { errorCode: 'UNAUTHORIZED' });
      }
      await expectUnreviewed(other, bob.cookie);
    } finally {
      await app.close();
    }
  },
);
