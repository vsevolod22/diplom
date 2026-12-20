import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { LedgerStore } from '../ledger/ledger-store.js';
import type { ScanLedger } from '../ledger/ledger.js';
import { PublicImageModule, configurePublicImageIngress } from '../oci/public-image.module.js';
import {
  PUBLIC_IMAGE_CHECKS_VERSION,
  PUBLIC_IMAGE_PROFILE,
  PUBLIC_IMAGE_RESOURCE_POLICY,
} from '../oci/public-image-policy.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import type { ImageSbom } from '../worker/cyclonedx-components.js';
import type { SbomDependencyGraph } from '../worker/sbom-dependency-graph.js';

const origin = 'http://127.0.0.1:8081';
const digest = (char: string) => `sha256:${char.repeat(64)}` as const;
const target = {
  registry: 'registry-1.docker.io',
  repository: 'example/app',
  digest: digest('a'),
  platform: 'linux/amd64',
};
const sbom: ImageSbom = {
  image: `${target.registry}/${target.repository}@${target.digest}`,
  platform: 'linux/amd64',
  os: { name: 'debian', version: '12' },
  components: [
    { ecosystem: 'deb', name: 'libc6', version: '1' },
    { ecosystem: 'npm', name: 'alpha', version: '1' },
    { ecosystem: 'npm', name: 'zeta', version: '1' },
  ],
};

function archiveReport(result: NonNullable<ArchiveScanReport['sbom']>): ArchiveScanReport {
  return {
    receipt: {
      ...target,
      configDigest: digest('b'),
      layerDigests: [digest('c')],
      diffIds: [digest('d')],
      archiveSha256: digest('e'),
      profileVersion: PUBLIC_IMAGE_PROFILE,
      resourcePolicyVersion: PUBLIC_IMAGE_RESOURCE_POLICY,
      checksVersion: PUBLIC_IMAGE_CHECKS_VERSION,
    },
    scannerVersion: '0.69.3',
    checkedAt: Date.now(),
    metrics: {
      wireBytes: 100,
      requests: 2,
      compressedBytes: 10,
      expandedBytes: 1024,
      entries: 1,
      archiveBytes: 2048,
      reservationPeak: 2048,
      scratchPeak: 2048,
    },
    sbom: result,
  };
}

async function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'sbom-dependencies-http-'));
  const env = {
    AUTH_DB_PATH: join(dir, 'auth.sqlite'),
    SCAN_LEDGER_PATH: join(dir, 'ledger.sqlite'),
    AUTH_ORIGIN: origin,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'false',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
  };
  const previous = Object.entries(env).map(([key]) => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  let app: NestExpressApplication | undefined;
  let base: string;
  async function reopen() {
    if (app) {
      await app.close();
      app = undefined;
    }

    app = await NestFactory.create<NestExpressApplication>(PublicImageModule, {
      logger: false,
      bodyParser: false,
    });
    configurePublicImageIngress(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api/v1`;
  }

  t.after(async () => {
    try {
      await app?.close();
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
  await reopen();
  async function register(name: string) {
    const response = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: `${name}@example.com`, password: 'disposable-test-password' }),
    });
    assert.equal(response.status, 201);
    const { id } = (await response.json()) as { id: string };

    return { id, cookie: response.headers.get('set-cookie')!.split(';')[0] };
  }

  const owner = await register('owner'),
    other = await register('other'),
    unenrolled = await register('unenrolled');
  process.env.SCAN_BROWSER_ALLOWED_USER_IDS = `${owner.id},${other.id}`;
  const path = (scanId: string) => `${base}/browser/scans/${scanId}/sbom/dependencies`;

  return {
    owner,
    other,
    unenrolled,
    reopen,
    path,
    get ledger() {
      return app!.get(LedgerStore).ledger!;
    },
    get base() {
      return base;
    },
    get: (scanId: string) => fetch(path(scanId), { headers: { cookie: owner.cookie } }),
  };
}

function enqueue(ledger: ScanLedger, subject: string, checks = '["sbom"]', pinned = target) {
  return ledger.enqueue({ ...pinned, subject, checks, scope: 'image', idempotencyKey: randomUUID() }).scanId;
}

async function unavailable(response: Response, scanId: string, reason: 'NO_GRAPH' | 'SBOM_NOT_CHECKED') {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { outcome: 'unavailable', scanId, reason });
}

test('browser SBOM dependencies are read-only, owner scoped, and closed without a checked graph', async (t) => {
  const f = await setup(t),
    { ledger, owner } = f;
  const id = enqueue(ledger, owner.id);
  const path = f.path(id);
  assert.equal((await fetch(path)).status, 401);
  const forbiddenHeaders: HeadersInit[] = [
    { cookie: f.unenrolled.cookie },
    { cookie: owner.cookie, authorization: 'Bearer invalid' },
    { cookie: owner.cookie, 'sec-fetch-site': 'cross-site' },
  ];
  for (const headers of forbiddenHeaders) {
    assert.equal((await fetch(path, { headers })).status, 403);
  }
  assert.equal((await fetch(path, { method: 'POST', headers: { cookie: owner.cookie } })).status, 404);
  assert.equal(
    (await fetch(`${f.base}/scans/${id}/sbom/dependencies`, { headers: { cookie: owner.cookie } })).status,
    404,
  );
  const foreign = await fetch(path, { headers: { cookie: f.other.cookie } });
  const absent = await fetch(f.path(randomUUID()), { headers: { cookie: f.other.cookie } });
  assert.equal(foreign.status, 404);
  assert.equal(absent.status, 404);
  assert.equal(foreign.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await foreign.json(), await absent.json());
  assert.equal((await f.get('not-a-scan-id')).status, 404);
  await unavailable(await f.get(id), id, 'SBOM_NOT_CHECKED');

  const job = ledger.claim()!;
  assert.equal(job.scanId, id);
  assert.equal(
    ledger.finishArchive(
      id,
      job.attempts,
      archiveReport({ outcome: 'checked', sbom }),
      undefined,
      job.leaseToken,
    ),
    true,
  );
  await unavailable(await f.get(id), id, 'NO_GRAPH');

  const legacyTarget = { ...target, repository: 'library/alpine' };
  const legacy = enqueue(ledger, owner.id, '["sbom"]', legacyTarget);
  const legacyJob = ledger.claim()!;
  assert.equal(legacyJob.scanId, legacy);
  assert.equal(
    ledger.finishWithSbom(
      legacy,
      legacyJob.attempts,
      {
        image: `${legacyTarget.registry}/${legacyTarget.repository}@${legacyTarget.digest}`,
        platform: 'linux/amd64',
        os: { name: 'alpine', version: '3.20' },
        components: [{ ecosystem: 'apk', name: 'busybox', version: '1' }],
      },
      '0.69.3',
      legacyJob.leaseToken,
    ),
    true,
  );
  await unavailable(await f.get(legacy), legacy, 'NO_GRAPH');

  const failed = enqueue(ledger, owner.id);
  const failedJob = ledger.claim()!;
  assert.equal(failedJob.scanId, failed);
  assert.equal(
    ledger.finishArchive(
      failed,
      failedJob.attempts,
      archiveReport({ outcome: 'failed', reason: 'SCAN_TIMEOUT' }),
      undefined,
      failedJob.leaseToken,
    ),
    true,
  );
  await unavailable(await f.get(failed), failed, 'SBOM_NOT_CHECKED');

  const noSbom = enqueue(ledger, owner.id, '["secret"]');
  assert.equal(ledger.cancel(noSbom, owner.id), 'cancelled');
  await unavailable(await f.get(noSbom), noSbom, 'SBOM_NOT_CHECKED');
});

test('browser SBOM dependencies expose only a terminal validated public archive graph after reopen', async (t) => {
  const f = await setup(t);
  const dependencyGraph: SbomDependencyGraph = {
    version: 1,
    edges: [
      [-2, 0],
      [-1, -2],
      [-1, 1],
      [1, 2],
    ],
  };
  const graphSbom = { ...sbom, dependencyGraph };
  const report = archiveReport({ outcome: 'checked', sbom: graphSbom });
  const id = enqueue(f.ledger, f.owner.id);
  const job = f.ledger.claim()!;
  assert.equal(job.scanId, id);
  assert.equal(f.ledger.checkpointArchive(job, 'sbom', report), true);
  await unavailable(await f.get(id), id, 'SBOM_NOT_CHECKED');
  assert.equal(f.ledger.finishArchive(id, job.attempts, report, undefined, job.leaseToken), true);
  await f.reopen();

  const response = await f.get(id);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { outcome: 'available', scanId: id, ...graphSbom });
  const otherHeaders = { cookie: f.other.cookie };
  const foreign = await fetch(f.path(id), { headers: otherHeaders });
  const absent = await fetch(f.path(randomUUID()), { headers: otherHeaders });
  assert.equal(foreign.status, 404);
  assert.equal(absent.status, 404);
  assert.deepEqual(await foreign.json(), await absent.json());

  const base = `${f.base}/browser/scans/${id}`;
  for (const suffix of ['/sbom?limit=1', '/sbom?view=report-v1&limit=5&ecosystem=deb', '']) {
    const flat = await fetch(`${base}${suffix}`, { headers: { cookie: f.owner.cookie } });
    assert.equal(flat.status, 200, suffix);
    const body = (await flat.json()) as { components?: unknown[] };
    assert.equal(JSON.stringify(body).includes('dependencyGraph'), false);

    if (suffix) {
      assert.deepEqual(body.components, [sbom.components[0]]);
    }
  }
});
