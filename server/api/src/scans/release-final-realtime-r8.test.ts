import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import type { ServerResponse } from 'node:http';
import test, { after } from 'node:test';

assert.equal(process.version, 'v23.11.0');
const directory = realpathSync(mkdtempSync(join(tmpdir(), 'release-final-realtime-r8-')));
// Establish a synthetic configuration BEFORE importing application modules; never consult dotenv/private state.
process.env = {
  NODE_ENV: 'test',
  TSX_DISABLE_CACHE: '1',
  SCAN_LEDGER_PATH: join(directory, 'unused-ledger.sqlite'),
  AUTH_DB_PATH: join(directory, 'unused-auth.sqlite'),
};
const denied = () => {
  throw new Error('Realtime offline qualification forbids network/listening');
};
net.Socket.prototype.connect = denied as typeof net.Socket.prototype.connect;
net.Server.prototype.listen = denied as typeof net.Server.prototype.listen;
// Throw-only stubs replace callable overloads, not the type-only __promisify__ namespace.
dns.lookup = denied as unknown as typeof dns.lookup;
dns.resolve = denied as unknown as typeof dns.resolve;
globalThis.fetch = denied;
syncBuiltinESMExports();
await import('reflect-metadata');
const { ScanLedger } = await import('../ledger/ledger.js');
const { ScansService } = await import('./scans.service.js');
const { BadRequestException, HttpException, NotFoundException } = await import('@nestjs/common');
import type { LedgerStore } from '../ledger/ledger-store.js';
import type { OciResolver } from '../oci/oci-resolver.js';
const identity = { subject: 'release-final-alice', scope: ['scan:create'] };
class Response extends EventEmitter {
  chunks: string[] = [];
  status = 0;
  headers: Record<string, string> = {};
  destroyed = false;
  ended = false;
  writeHead(status: number, headers: Record<string, string>) {
    this.status = status;
    this.headers = headers;

    return this;
  }
  write(value: string) {
    this.chunks.push(value);

    return true;
  }
  end() {
    this.ended = true;
    this.emit('close');

    return this;
  }
  get text() {
    return this.chunks.join('');
  }
  asResponse() {
    return this as unknown as ServerResponse;
  }
  disconnect() {
    this.destroyed = true;
    this.emit('close');
  }
}
let index = 0;
function fixture() {
  const path = join(directory, `fixture-${++index}.sqlite`);
  let ledger = new ScanLedger(path);
  const store = {
    get ledger() {
      return ledger;
    },
  } as LedgerStore;
  const resolver = new Proxy(
    {},
    {
      get() {
        throw new Error('Resolver/scanner must not be used');
      },
    },
  ) as OciResolver;
  const service = new ScansService(store, resolver);
  const { scanId } = ledger.enqueue({
    subject: identity.subject,
    idempotencyKey: `fixture-${index}`,
    registry: 'registry-1.docker.io',
    repository: 'library/alpine',
    digest: `sha256:${'a'.repeat(64)}`,
    platform: 'linux/amd64',
    checks: '["secret"]',
  });

  return {
    get ledger() {
      return ledger;
    },
    service,
    scanId,
    reopen() {
      ledger.close();
      ledger = new ScanLedger(path);
    },
    dispose() {
      ledger.close();
    },
  };
}

function events(response: Response) {
  return Array.from(response.text.matchAll(/id: (\d+)\nevent: scan\ndata: ([^\n]+)/g), (match) => ({
    id: Number(match[1]),
    ...JSON.parse(match[2]),
  }));
}

after(() => rmSync(directory, { recursive: true, force: true }));

test('A1 disconnect/reopen: durable exclusive cursor replay agrees with status after synthetic completion', () => {
  const f = fixture(),
    first = new Response();
  try {
    f.service.events(identity, f.scanId, undefined, first.asResponse());
    assert.equal(first.headers['X-Accel-Buffering'], 'no');
    const queued = events(first).at(-1)!;
    assert.equal(queued.state, 'queued');
    first.disconnect();
    const job = f.ledger.claim()!;
    // Synthetic result commit only: no worker, OCI resolver or scan process runs.
    assert.equal(f.ledger.finishWithResult(f.scanId, job.attempts, [], '0.69.3', job.leaseToken), true);
    const expected = f.service.status(identity, f.scanId);
    f.reopen();
    const replay = new Response();
    f.service.events(identity, f.scanId, String(queued.id), replay.asResponse());
    assert.deepEqual(
      events(replay).map((event) => event.state),
      ['running', 'completed'],
    );
    assert.ok(events(replay).every((event) => event.id > queued.id && event.scanId === f.scanId));
    assert.equal(replay.ended, true);
    assert.deepEqual(f.service.status(identity, f.scanId), expected);
    const exhausted = new Response();
    f.service.events(identity, f.scanId, String(events(replay).at(-1)!.id), exhausted.asResponse());
    assert.deepEqual(events(exhausted), []);
    assert.equal(exhausted.ended, true);
  } finally {
    first.disconnect();
    f.dispose();
  }
});

test('A2 close releases exactly the occupied subject stream slots; reconnect does not leak quota', () => {
  const f = fixture(),
    active: Response[] = [];
  try {
    for (let cycle = 0; cycle < 3; cycle++) {
      for (let slot = 0; slot < 6; slot++) {
        const response = new Response();
        f.service.events(identity, f.scanId, undefined, response.asResponse());
        active.push(response);
      }
      const overflow = new Response();
      assert.throws(
        () => f.service.events(identity, f.scanId, undefined, overflow.asResponse()),
        (error) => error instanceof HttpException && error.getStatus() === 429,
      );
      assert.equal(overflow.status, 0);
      for (const response of active.splice(0)) {
        response.disconnect();
      }
    }
  } finally {
    for (const response of active) {
      response.disconnect();
    }
    f.dispose();
  }
});

test('A3 foreign owner and malformed Last-Event-ID fail before headers even with a real persisted cursor', () => {
  const f = fixture();
  try {
    const cursor = String(f.ledger.events(f.scanId, identity.subject, null)![0].id);
    const foreign = new Response();
    assert.throws(
      () =>
        f.service.events(
          { ...identity, subject: 'release-final-bob' },
          f.scanId,
          cursor,
          foreign.asResponse(),
        ),
      NotFoundException,
    );
    assert.equal(foreign.status, 0);
    assert.equal(foreign.text, '');
    for (const invalid of ['01', '-1', '1.0', '9007199254740992', ['1', '2']]) {
      const response = new Response();
      assert.throws(
        () => f.service.events(identity, f.scanId, invalid, response.asResponse()),
        BadRequestException,
      );
      assert.equal(response.status, 0);
      assert.equal(response.text, '');
    }
  } finally {
    f.dispose();
  }
});

test('A4 idle attached stream closes on session revocation without emitting private diagnostics', async () => {
  const f = fixture(),
    response = new Response();
  let revoked = false;
  try {
    f.service.events(identity, f.scanId, undefined, response.asResponse(), (action) => {
      if (revoked) {
        throw new Error('synthetic-private-revocation-canary');
      }

      return action();
    });
    assert.equal(events(response).length, 1);
    revoked = true;
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(
        () => reject(new Error('Revoked stream did not close within bounded poll')),
        2500,
      );
      response.once('close', () => {
        clearTimeout(deadline);
        resolve();
      });
    });
    assert.equal(response.ended, true);
    assert.equal(events(response).length, 1);
    assert.doesNotMatch(response.text, /synthetic-private-revocation-canary/);
    assert.equal(f.service.status(identity, f.scanId).state, 'queued');
  } finally {
    response.disconnect();
    f.dispose();
  }
});
