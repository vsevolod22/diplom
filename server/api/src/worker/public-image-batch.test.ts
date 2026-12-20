import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ScanLedger } from '../ledger/ledger.js';
import { consumeOne } from './outbox-consumer.js';
import { publicReport, publicTarget } from './public-image-test-fixtures.js';

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'public-batch-'));
  const ledger = new ScanLedger(join(dir, 'ledger.sqlite'));
  const enqueue = (subject: string, checks = '["secret","vuln"]') => {
    const { scanId } = ledger.enqueue({
      ...publicTarget,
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
    { timeoutMs: 1000, dbDir: '/unused', publicImagePolicy: true, parallelArchiveDigest: publicTarget.digest },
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

test('a parallel lease cannot skip a different digest or select a non-archive job', () => {
  const f = fixture();
  try {
    const first = f.enqueue('first');
    const pin = { publicArchiveDigest: publicTarget.digest };
    const other = { publicArchiveDigest: `sha256:${'b'.repeat(64)}` };
    const now = Date.now();
    assert.equal(f.ledger.claim(now, 1000, 627_000, other, true), undefined);
    assert.equal(f.ledger.claim(now, 1000, 627_000, pin, false), undefined);
    assert.equal(first(), 'queued');
    assert.ok(f.ledger.claim(now, 1000, 627_000, pin, true));
    const second = f.enqueue('second', '["secret"]');
    assert.equal(f.ledger.claim(Date.now(), 1000, 627_000, pin, true), undefined);
    assert.equal(second(), 'queued');
  } finally {
    f.close();
  }
});
