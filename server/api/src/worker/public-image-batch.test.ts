import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ScanLedger } from '../ledger/ledger.js';
import { ArchiveCapacity } from '../oci/archive-capacity.js';
import { consumeOne } from './outbox-consumer.js';
import { publicReport, publicTarget } from './public-image-test-fixtures.js';

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'public-batch-'));
  const ledger = new ScanLedger(join(dir, 'ledger.sqlite'));
  const enqueue = (
    subject: string,
    checks = '["secret","vuln"]',
    repository: string = publicTarget.repository,
  ) => {
    const { scanId } = ledger.enqueue({
      ...publicTarget,
      repository,
      subject,
      idempotencyKey: `batch-${subject}`,
      scope: 'image',
      checks,
    });

    return () => ledger.state(scanId, subject);
  };

  return {
    ledger,
    enqueue,
    close() {
      ledger.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('five public archive runners overlap with separate leases; sixth stays queued', async () => {
  const f = fixture();
  const states = Array.from({ length: 6 }, (_, i) => f.enqueue(`owner-${i}`));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const signals = new Set<AbortSignal>();
  const batch = consumeOne(
    f.ledger,
    { timeoutMs: 1000, dbDir: '/unused', publicImagePolicy: true, imageConcurrency: 5 },
    undefined,
    Date.now(),
    undefined,
    undefined,
    undefined,
    async (_, options) => {
      signals.add(options.signal!);
      await gate;

      return { ...publicReport(), vuln: { outcome: 'failed', reason: 'DB_UNAVAILABLE' } };
    },
  );
  try {
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(signals.size, 5);
    assert.equal(states.filter((state) => state() === 'running').length, 5);
    assert.equal(states.filter((state) => state() === 'queued').length, 1);
    release();
    assert.equal(await batch, true);
    assert.equal(states.filter((state) => state() === 'partial').length, 5);
  } finally {
    release();
    await Promise.allSettled([batch]);
    f.close();
  }
});

test('large images have exclusive scratch access and abort unblocks the next waiter', async () => {
  const capacity = new ArchiveCapacity();
  const signal = new AbortController().signal;
  const slots = await Promise.all(Array.from({ length: 5 }, () => capacity.acquire(1000, signal)));
  const order: string[] = [];
  const large = capacity.acquire(33 * 1024 ** 2, signal).then((release) => {
    order.push('large');

    return release;
  });
  const small = capacity.acquire(1000, signal).then((release) => {
    order.push('small');

    return release;
  });
  slots.slice(1).forEach((release) => release());
  await Promise.resolve();
  assert.deepEqual(order, []);
  slots[0]();
  const releaseLarge = await large;
  assert.deepEqual(order, ['large']);
  releaseLarge();
  const releaseSmall = await small;
  const controller = new AbortController();
  const waiting = capacity.acquire(64 * 1024 ** 2, controller.signal);
  const next = capacity.acquire(1000, signal);
  controller.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  (await next)();
  releaseSmall();
});

test('a parallel lease requires public composition and cannot skip a non-archive job', () => {
  const f = fixture();
  try {
    const first = f.enqueue('first');
    const now = Date.now();
    assert.equal(f.ledger.claim(now, 1000, 627_000, 'public-archive', false), undefined);
    assert.equal(first(), 'queued');
    assert.ok(f.ledger.claim(now, 1000, 627_000, 'public-archive', true));
    const second = f.enqueue('second', '["secret"]', 'library/alpine');
    assert.equal(f.ledger.claim(Date.now(), 1000, 627_000, 'public-archive', true), undefined);
    assert.equal(second(), 'queued');
  } finally {
    f.close();
  }
});
