import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import { ScanLedger } from '../ledger/ledger.js';
import type { LedgerStore } from '../ledger/ledger-store.js';
import type { OciResolver } from '../oci/oci-resolver.js';
import { ImageFailure } from '../oci/image-failure.js';
import { publicDb } from '../worker/public-image-test-fixtures.js';
import { PublicImageScansService, type PublicImageInspector } from './public-image-scans.service.js';

const identity = (subject: string) => ({ subject, scope: ['scan:create'] });
const request = (key: string, checks = ['secret']) => ({
  imageReference: 'registry-1.docker.io/example/app:stable',
  scope: 'image',
  checks,
  idempotencyKey: `permit-${key}`,
});
const target = {
  registry: 'registry-1.docker.io',
  repository: 'example/app',
  digest: `sha256:${'a'.repeat(64)}` as const,
  configDigest: `sha256:${'b'.repeat(64)}`,
  platform: 'linux/amd64',
  layers: [
    {
      digest: `sha256:${'c'.repeat(64)}`,
      size: 100,
      mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip',
    },
  ],
};
const status = (expected: number) => (error: unknown) =>
  error instanceof HttpException && error.getStatus() === expected;
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { promise, release };
}

function setup(inspect: PublicImageInspector) {
  const directory = mkdtempSync(join(tmpdir(), 'public-permit-'));
  const ledger = new ScanLedger(join(directory, 'ledger.sqlite'));
  let admissions = 0,
    reservations = 0,
    dbChecks = 0,
    readyChecks = 0;
  const admission = ledger.checkAdmission.bind(ledger),
    reserve = ledger.reserveAttempt.bind(ledger);
  ledger.checkAdmission = (...args) => {
    admissions++;

    return admission(...args);
  };
  ledger.reserveAttempt = (...args) => {
    reservations++;

    return reserve(...args);
  };
  class Service extends PublicImageScansService {
    protected override async readiness() {
      readyChecks++;

      return true;
    }
    protected override async vulnDbReady() {
      dbChecks++;

      return publicDb();
    }
  }
  const store = { ledger } as LedgerStore,
    resolver = {} as OciResolver;

  return {
    ledger,
    service: () => new Service(store, resolver, inspect),
    counts: () => ({ admissions, reservations, dbChecks, readyChecks }),
    close() {
      ledger.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

test('twenty simultaneous owners share only in-flight DB verification, each gets a separate scan', async () => {
  const previous = process.env;
  process.env = { ...previous, SCAN_PUBLIC_CREATE_LIMIT: '20', SCAN_VULN_ENABLED: 'true' };
  const blocked = gate();
  const f = setup(async () => {
    await blocked.promise;

    return target;
  });
  const service = f.service();
  const create = (user: string) => service.create(identity(user), request(user, ['vuln']));
  const pending = Array.from({ length: 20 }, (_, i) => create(`owner-${i}`));
  try {
    await assert.rejects(create('overflow'), status(429));
    assert.equal(f.counts().admissions, 20);
    assert.equal(f.counts().reservations, 20);
    assert.equal(f.counts().dbChecks, 1);
    blocked.release();
    const receipts = await Promise.all(pending);
    assert.equal(new Set(receipts.map((item) => item.scanId)).size, 20);
    assert.equal(f.ledger.pending().length, 20);
    assert.ok((await create('overflow')).scanId);
    assert.equal(f.counts().dbChecks, 2);
  } finally {
    blocked.release();
    await Promise.allSettled(pending);
    process.env = previous;
    f.close();
  }
});

test('failed verification is shared only within one release and retried after settlement', async () => {
  const previous = process.env;
  process.env = {
    ...previous,
    SCAN_PUBLIC_CREATE_LIMIT: '20',
    SCAN_VULN_ENABLED: 'true',
    SCAN_VULN_RELEASE_DIR: '/first-release',
  };
  const f = setup(async () => target);
  try {
    const service = f.service();
    let attempts = 0;
    Object.defineProperty(service, 'vulnDbReady', {
      value: async () => {
        attempts++;

        return attempts > 1 ? publicDb() : false;
      },
    });
    const create = (user: string) => service.create(identity(user), request(user, ['vuln']));
    const failed = [assert.rejects(create('alice'), status(503)), assert.rejects(create('bob'), status(503))];
    process.env.SCAN_VULN_RELEASE_DIR = '/different-release';
    const changed = create('carol');
    await Promise.all(failed);
    assert.ok((await changed).scanId);
    assert.equal(attempts, 2);
    process.env.SCAN_VULN_RELEASE_DIR = '/first-release';
    assert.ok((await create('alice')).scanId);
    assert.equal(attempts, 3);
  } finally {
    process.env = previous;
    f.close();
  }
});

test('shared public permit is 2 global/1 owner before admission, reserve, DB hashing and inspection; committed replay bypasses it', async () => {
  const entered = gate(),
    blocked = gate();
  let inspections = 0;
  const f = setup(async () => {
    inspections++;

    if (inspections >= 2) {
      entered.release();
      await blocked.promise;
    }

    return target;
  });
  const previous = process.env.SCAN_VULN_ENABLED;
  process.env.SCAN_VULN_ENABLED = 'true';
  const pending: Promise<unknown>[] = [];
  try {
    const first = f.service(),
      second = f.service(),
      third = f.service();
    const receipt = await first.create(identity('saved'), request('saved'));
    pending.push(first.create(identity('alice'), request('alice')));
    await entered.promise;
    const afterAlice = f.counts();
    await assert.rejects(second.create(identity('alice'), request('same-owner', ['vuln'])), status(429));
    assert.deepEqual(f.counts(), afterAlice);
    pending.push(second.create(identity('bob'), request('bob')));
    // Async readiness must have resolved and inspection must have started before checking the third owner.
    for (let i = 0; inspections < 3 && i < 20; i++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(inspections, 3);
    const saturated = f.counts();
    await assert.rejects(third.create(identity('charlie'), request('global', ['vuln'])), status(429));
    assert.deepEqual(f.counts(), saturated, 'no expensive or durable preflight under saturation');
    assert.deepEqual(await third.create(identity('saved'), request('saved')), receipt);
    await assert.rejects(third.create(identity('saved'), request('saved', ['sbom'])), status(409));
    assert.deepEqual(f.counts(), saturated, 'replay and conflict do not consume another permit');
    blocked.release();
    await Promise.all(pending);
    assert.ok((await third.create(identity('charlie'), request('released'))).scanId);
    assert.equal(f.counts().dbChecks, 0);
  } finally {
    blocked.release();
    await Promise.allSettled(pending);
    f.close();

    if (previous === undefined) {
      delete process.env.SCAN_VULN_ENABLED;
    } else {
      process.env.SCAN_VULN_ENABLED = previous;
    }
  }
});

test('public permit is already held during DB preflight and releases on rejected DB verification', async () => {
  const entered = gate(),
    release = gate();
  const f = setup(async () => target);
  const previous = process.env.SCAN_VULN_ENABLED;
  process.env.SCAN_VULN_ENABLED = 'true';
  let pending: Promise<unknown> | undefined;
  try {
    const first = f.service(),
      second = f.service();
    Object.defineProperty(first, 'vulnDbReady', {
      value: async () => {
        entered.release();
        await release.promise;

        return false;
      },
    });
    pending = assert.rejects(first.create(identity('alice'), request('db-rejected', ['vuln'])), status(503));
    await entered.promise;
    const before = f.counts();
    await assert.rejects(second.create(identity('alice'), request('db-saturated', ['vuln'])), status(429));
    assert.deepEqual(f.counts(), before);
    release.release();
    await pending;
    assert.ok((await second.create(identity('alice'), request('after-db'))).scanId);
  } finally {
    release.release();
    await pending;
    f.close();

    if (previous === undefined) {
      delete process.env.SCAN_VULN_ENABLED;
    } else {
      process.env.SCAN_VULN_ENABLED = previous;
    }
  }
});

test('public permit releases after registry failure, session guard rejection and preflight rejection', async () => {
  let mode: 'registry' | 'ok' = 'registry';
  const f = setup(async () => {
    if (mode === 'registry') {
      throw new ImageFailure('DO_NOT_PUBLISH', { reason: 'REGISTRY_UNAVAILABLE', stage: 'inspection' });
    }

    return target;
  });
  try {
    const service = f.service();
    await assert.rejects(service.create(identity('alice'), request('registry')), status(503));
    mode = 'ok';
    await assert.rejects(
      service.create(identity('alice'), request('guard'), () => {
        throw new Error('session revoked');
      }),
      status(503),
    );
    assert.equal(f.ledger.pending().length, 0);
    assert.ok((await service.create(identity('alice'), request('success'))).scanId);
    const other = f.service();
    Object.defineProperty(other, 'readiness', { value: async () => false });
    await assert.rejects(other.create(identity('bob'), request('readiness')), status(503));
    assert.ok((await service.create(identity('bob'), request('after-readiness'))).scanId);
  } finally {
    f.close();
  }
});
