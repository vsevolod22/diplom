import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ScanLedger } from '../ledger/ledger.js';
import type { LedgerStore } from '../ledger/ledger-store.js';
import type { OciResolver } from '../oci/oci-resolver.js';
import {
  ImageFailure,
  imageFailureDetail,
  isImageFailureDetail,
  registryFailureDetail,
  type ImageFailureDetail,
} from '../oci/image-failure.js';
import {
  PUBLIC_IMAGE_LIMITS as L,
  PUBLIC_IMAGE_V1_LIMITS as V1,
  publicReceiptLimits,
} from '../oci/public-image-policy.js';
import { ArchiveAttemptBudget } from '../oci/archive-budget.js';
import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import {
  publicLifecycle,
  publicReport,
  publicTarget,
  publicVulnOptions,
} from '../worker/public-image-test-fixtures.js';
import { scanPublicImageArchive, type ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { validateArchiveReport } from '../worker/archive-result-contract.js';
import { PublicImageScansService } from './public-image-scans.service.js';
import { ScansService } from './scans.service.js';

const detail = { reason: 'RESOURCE_LIMIT', stage: 'scan', resource: 'output_bytes' } as const;
const identity = { subject: 'alice', scope: ['scan:create', 'scan:list'] };
const rawCanary =
  'https://user:PRIVATE_CANARY@registry.example/path?token=PRIVATE_CANARY /private/file stderr=PRIVATE_CANARY';

test('failure detail has a closed reason/stage/resource grammar, rejects getters/raw fields and never trusts duck typing', () => {
  const stages = ['inspection', 'download', 'decode', 'archive', 'scan'];
  const reasons = [
    'IMAGE_NOT_ACCESSIBLE',
    'PLATFORM_UNSUPPORTED',
    'FORMAT_UNSUPPORTED',
    'IMAGE_INVALID',
    'INTEGRITY_FAILED',
    'ARCHIVE_UNSAFE',
    'REGISTRY_RATE_LIMITED',
    'REGISTRY_UNAVAILABLE',
    'DEADLINE_EXCEEDED',
    'SCANNER_FAILED',
  ];
  for (const stage of stages) {
    for (const reason of reasons) {
      assert.equal(isImageFailureDetail({ reason, stage }), true);
      assert.equal(isImageFailureDetail({ reason, stage, resource: 'layer_bytes' }), false);
    }
    for (const resource of [
      'layers',
      'layer_bytes',
      'download_bytes',
      'expanded_bytes',
      'file_bytes',
      'entries',
      'scratch_bytes',
      'requests',
      'output_bytes',
    ]) {
      assert.equal(isImageFailureDetail({ reason: 'RESOURCE_LIMIT', stage, resource }), true);
    }
  }
  let getterCalls = 0;
  const accessor = Object.defineProperty({ stage: 'scan' }, 'reason', {
    enumerable: true,
    get() {
      getterCalls++;

      return 'SCANNER_FAILED';
    },
  });
  for (const invalid of [
    accessor,
    null,
    [],
    'RESOURCE_LIMIT',
    {},
    { ...detail, reason: rawCanary },
    { ...detail, stage: rawCanary },
    { ...detail, resource: rawCanary },
    { ...detail, stderr: rawCanary },
    { ...detail, resource: undefined },
    { ...detail, [Symbol('raw')]: rawCanary },
  ]) {
    assert.equal(isImageFailureDetail(invalid), false);
  }
  assert.equal(getterCalls, 0);
  assert.equal(imageFailureDetail({ failureDetail: detail }), undefined);
  assert.equal(imageFailureDetail(new Error(rawCanary)), undefined);
  assert.deepEqual(imageFailureDetail(new ImageFailure(rawCanary, detail)), detail);
  for (const code of [401, 403, 404, 429, 500, 503]) {
    assert.deepEqual(registryFailureDetail(code, 'inspection'), {
      stage: 'inspection',
      reason: [401, 403, 404].includes(code)
        ? 'IMAGE_NOT_ACCESSIBLE'
        : code === 429
          ? 'REGISTRY_RATE_LIMITED'
          : 'REGISTRY_UNAVAILABLE',
    });
  }
});

test('public v2 transfer limits differ only in reviewed fields; v1 reports retain exact old tuple and bounds', () => {
  assert.equal(L.compressedLayer, 256 * 1024 ** 2);
  assert.equal(L.compressedTotal, 768 * 1024 ** 2);
  assert.equal(L.wireBytes, 800 * 1024 ** 2);
  for (const key of Object.keys(V1) as Array<keyof typeof V1>) {
    if (!['compressedLayer', 'compressedTotal', 'wireBytes'].includes(key)) {
      assert.equal(L[key], V1[key], key);
    }
  }
  assert.equal(L.expandedLayer, 512 * 1024 ** 2);
  assert.equal(L.expandedTotal, 1024 * 1024 ** 2);
  assert.equal(L.scratchBytes, 2048 * 1024 ** 2);
  for (const legacy of [false, true]) {
    const report = publicReport();

    if (legacy) {
      report.receipt = {
        ...report.receipt,
        resourcePolicyVersion: 'public-hub-resources-v1',
        checksVersion: 'trivy-0.69.3-public-archive-v1',
      };
    }

    const limits = legacy ? V1 : L;
    assert.equal(publicReceiptLimits(report.receipt), limits);
    report.metrics = {
      wireBytes: limits.wireBytes,
      compressedBytes: limits.compressedTotal,
      requests: limits.requests,
      expandedBytes: limits.expandedTotal,
      entries: limits.entries,
      archiveBytes: limits.archiveBytes,
      reservationPeak: limits.scratchBytes,
      scratchPeak: limits.scratchBytes,
    };
    assert.doesNotThrow(() => validateArchiveReport(JSON.parse(JSON.stringify(report)), ['secret']));
    for (const key of Object.keys(report.metrics) as Array<keyof typeof report.metrics>) {
      const over = structuredClone(report);
      over.metrics[key]++;
      assert.throws(() => validateArchiveReport(over, ['secret']), TypeError, key);
    }
    const mixed = structuredClone(report);
    mixed.receipt.checksVersion = legacy
      ? 'trivy-0.69.3-public-archive-v2'
      : 'trivy-0.69.3-public-archive-v1';
    assert.equal(publicReceiptLimits(mixed.receipt), undefined);
    assert.throws(() => validateArchiveReport(mixed, ['secret']));
    report.secret = { outcome: 'failed', reason: 'SCAN_FAILED', failureDetail: detail };

    if (legacy) {
      assert.throws(() => validateArchiveReport(report, ['secret']));
    } else {
      assert.doesNotThrow(() => validateArchiveReport(report, ['secret']));
    }
  }
  for (const [method, maximum] of [
    ['wire', L.wireBytes],
    ['layer', L.compressedTotal],
    ['reserve', L.scratchBytes],
  ] as const) {
    const budget = new ArchiveAttemptBudget(undefined, PUBLIC_IMAGE_PROFILE);
    budget[method](maximum);
    assert.throws(() => budget[method](1));
    assert.throws(() => budget.request(), 'sticky failure');
  }
});

test('receipt-backed worker failure checkpoints and real SQLite/reopen project safe detail through every public report view', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'public-detail-'));
  const file = join(directory, 'ledger.sqlite');
  let ledger = new ScanLedger(file);
  const checks = ['secret', 'sbom', 'vuln'] as const;
  const checkpoints: ArchiveScanReport[] = [];
  try {
    const id = ledger.enqueue({
      subject: 'alice',
      idempotencyKey: 'failure-detail',
      ...publicTarget,
      scope: 'image',
      checks: JSON.stringify(checks),
    }).scanId;
    const job = ledger.claim()!;
    const { lifecycle } = await publicLifecycle(async () => {
      throw new ImageFailure(rawCanary, detail);
    });
    const report = await scanPublicImageArchive(
      [...checks],
      {
        target: publicTarget,
        vuln: publicVulnOptions,
        // verifiedDb is the explicit synthetic lifecycle seam; no release files are read.
        onCheckpoint(check, completed) {
          checkpoints.push(completed);

          return ledger.checkpointArchive(job, check, completed);
        },
      },
      lifecycle,
    );

    assert.deepEqual(checkpoints[0].secret, {
      outcome: 'failed',
      reason: 'SCAN_FAILED',
      failureDetail: detail,
    });
    assert.equal(ledger.finishArchive(id, job.attempts, report, undefined, job.leaseToken), true);
    ledger.close();
    ledger = new ScanLedger(file);
    assert.deepEqual(ledger.archiveResult(id, 'alice'), report);
    assert.equal(ledger.archiveResult(id, 'bob'), undefined);
    const service = new PublicImageScansService({ ledger } as LedgerStore, {} as OciResolver);
    const status = service.status(identity, id);
    for (const check of checks) {
      assert.deepEqual(status.perCheck[check]?.failureDetail, detail);
    }
    const secretCoverage = service.results(identity, id, undefined, undefined).coverage;
    const sbom = service.sbom(identity, id, undefined, undefined);
    const vuln = service.vuln(identity, id, undefined, undefined);
    assert.ok(secretCoverage);
    assert.ok('failureDetail' in secretCoverage);
    assert.deepEqual(secretCoverage.failureDetail, detail);
    assert.ok('failureDetail' in sbom);
    assert.deepEqual(sbom.failureDetail, detail);
    assert.ok('failureDetail' in vuln);
    assert.deepEqual(vuln.failureDetail, detail);
    for (const check of checks) {
      const page = service.report(identity, id, check, { view: 'report-v1' });
      assert.ok(JSON.stringify(page).includes('output_bytes'), check);
      assert.equal(JSON.stringify(page).includes('PRIVATE_CANARY'), false);
    }
    assert.equal(JSON.stringify({ report, status, checkpoints }).includes('PRIVATE_CANARY'), false);
    assert.throws(() => service.status({ ...identity, subject: 'bob' }, id));
  } finally {
    ledger.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('v1 archive rows remain readable after SQLite reopen while forged v2 details cannot enter durable storage', () => {
  const directory = mkdtempSync(join(tmpdir(), 'public-detail-legacy-'));
  const file = join(directory, 'ledger.sqlite');
  let ledger = new ScanLedger(file);
  try {
    for (const legacy of [true, false]) {
      const id = ledger.enqueue({
        subject: 'alice',
        idempotencyKey: `versioned-${legacy}`,
        ...publicTarget,
        scope: 'image',
        checks: '["secret"]',
      }).scanId;
      const job = ledger.claim()!,
        report = publicReport();

      if (legacy) {
        report.receipt = {
          ...report.receipt,
          resourcePolicyVersion: 'public-hub-resources-v1',
          checksVersion: 'trivy-0.69.3-public-archive-v1',
        };
      }

      for (const invalid of [
        { ...detail, reason: rawCanary },
        { ...detail, stage: rawCanary },
        { ...detail, resource: rawCanary },
        { ...detail, path: rawCanary },
        { reason: 'SCANNER_FAILED', stage: 'scan', resource: 'output_bytes' },
      ]) {
        const forged = {
          ...report,
          secret: { outcome: 'failed', reason: 'SCAN_FAILED', failureDetail: invalid },
        } as ArchiveScanReport;
        assert.throws(() => ledger.checkpointArchive(job, 'secret', forged), TypeError);
        assert.throws(
          () => ledger.finishArchive(id, job.attempts, forged, undefined, job.leaseToken),
          TypeError,
        );
        assert.equal(ledger.archiveResult(id, 'alice'), undefined);
        assert.equal(ledger.state(id, 'alice'), 'running');
      }
      assert.equal(ledger.finishArchive(id, job.attempts, report, undefined, job.leaseToken), true);
      ledger.close();
      ledger = new ScanLedger(file);
      assert.deepEqual(ledger.archiveResult(id, 'alice'), report);
      assert.equal(
        new PublicImageScansService({ ledger } as LedgerStore, {} as OciResolver).status(identity, id)
          .perCheck.secret?.outcome,
        'checked',
      );
    }
  } finally {
    ledger.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('pre-receipt public eligibility/create disclose only typed safe detail; legacy and raw/forged errors stay generic', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'public-detail-preflight-'));
  const ledger = new ScanLedger(join(directory, 'ledger.sqlite'));
  const safe: ImageFailureDetail = { reason: 'RESOURCE_LIMIT', stage: 'inspection', resource: 'layer_bytes' };
  const request = {
    imageReference: 'registry-1.docker.io/example/app:stable',
    checks: ['secret'],
    scope: 'image',
    idempotencyKey: 'preflight-safe',
  };
  try {
    for (const error of [
      new ImageFailure(rawCanary, safe),
      new Error(rawCanary),
      { failureDetail: safe, message: rawCanary },
    ]) {
      class Public extends PublicImageScansService {
        protected override async readiness() {
          return true;
        }
      }
      const service = new Public({ ledger } as LedgerStore, {} as OciResolver, async () => {
        throw error;
      });
      const eligible = await service.eligibility(identity, {
        imageReference: request.imageReference,
        checks: request.checks,
      });
      assert.deepEqual(eligible.failureDetail, error instanceof ImageFailure ? safe : undefined);
      await assert.rejects(service.create(identity, request), (failure) => {
        const response = (failure as { getResponse(): object }).getResponse();
        assert.deepEqual(response, {
          errorCode: 'SCANNER_UNAVAILABLE',
          ...(error instanceof ImageFailure ? { failureDetail: safe } : {}),
        });
        assert.equal(JSON.stringify(response).includes('PRIVATE_CANARY'), false);

        return true;
      });
    }
    class Legacy extends ScansService {
      protected override async readiness() {
        return true;
      }
      protected override async resolveTarget(): Promise<never> {
        throw new ImageFailure(rawCanary, safe);
      }
    }
    const legacy = new Legacy({ ledger } as LedgerStore, {} as OciResolver);
    const result = await legacy.eligibility(identity, {
      imageReference: 'registry-1.docker.io/library/alpine:3.20',
      checks: ['secret'],
    });
    assert.equal('failureDetail' in result, false);
    assert.equal(ledger.pending().length, 0, 'pre-receipt failures must never fabricate a receipt/job');
  } finally {
    ledger.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
