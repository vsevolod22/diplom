import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import type { LedgerStore } from '../server/api/src/ledger/ledger-store.js';
import type { OciResolver } from '../server/api/src/oci/oci-resolver.js';
import { ScanLedger } from '../server/api/src/ledger/ledger.js';
import { ScansService } from '../server/api/src/scans/scans.service.js';

const requireApi = createRequire(new URL('../server/api/package.json', import.meta.url));
requireApi('reflect-metadata');
const directory = fileURLToPath(
  new URL('../test-results/release-20261114-realtime/ledger-fixtures/', import.meta.url),
);
mkdirSync(directory, { recursive: true });
const identity = { subject: 'release-realtime-fixture-alice', scope: ['scan:create'] };

class Sink extends EventEmitter {
  chunks: string[] = [];
  status = 0;
  headers: unknown;
  destroyed = false;
  ended = false;
  slow = false;
  writeHead(status: number, headers: unknown) {
    this.status = status;
    this.headers = headers;

    return this;
  }
  write(chunk: string) {
    this.chunks.push(chunk);

    return !this.slow;
  }
  end() {
    this.ended = true;
    this.emit('close');

    return this;
  }
  get text() {
    return this.chunks.join('');
  }
  get events() {
    return this.text
      .split('\n\n')
      .filter((frame) => frame.includes('event: scan'))
      .map((frame) => ({
        id: Number(/^id: (\d+)$/m.exec(frame)![1]),
        ...JSON.parse(/^data: (.+)$/m.exec(frame)![1]),
      }));
  }
  get response() {
    return this as unknown as ServerResponse;
  }
}
function setup() {
  const path = `${mkdtempSync(`${directory}case-`)}/fixture.sqlite`;
  let ledger = new ScanLedger(path);
  const sinks: Sink[] = [];
  // No LedgerStore/OciResolver constructor, app bootstrap, user auth or scanner composition.
  const store = {
    get ledger() {
      return ledger;
    },
  } as LedgerStore;
  const resolver = new Proxy(
    {},
    {
      get() {
        throw new Error('Resolver forbidden in isolated realtime qualification');
      },
    },
  ) as OciResolver;
  let service = new ScansService(store, resolver);
  const seed = (subject = identity.subject, key = 'synthetic-row') =>
    ledger.enqueue({
      subject,
      idempotencyKey: key,
      registry: 'registry-1.docker.io',
      repository: 'library/alpine',
      digest: `sha256:${'a'.repeat(64)}`,
      platform: 'linux/amd64',
      checks: '["secret"]',
    }).scanId;
  const scanId = seed();
  const sink = () => {
    const response = new Sink();
    sinks.push(response);

    return response;
  };

  return {
    get ledger() {
      return ledger;
    },
    get service() {
      return service;
    },
    scanId,
    seed,
    sink,
    reopen() {
      for (const response of sinks) {
        response.emit('close');
      }
      ledger.close();
      ledger = new ScanLedger(path);
      service = new ScansService(store, resolver);
    },
    close() {
      for (const response of sinks) {
        response.emit('close');
      }
      ledger.close();
    },
  };
}

// All ledger rows/results below are synthetic fixture inputs, never scanner output or actual scans.
test('R6/R9 seeded durable replay and nonzero finding identities survive ledger/service recreation', () => {
  const f = setup();
  try {
    const queued = f.ledger.events(f.scanId, identity.subject, null)![0];
    const job = f.ledger.claim()!;
    assert.equal(job.scanId, f.scanId);
    assert.equal(
      f.ledger.finishWithResult(
        f.scanId,
        job.attempts,
        [{ findingId: 'secret-0-1', ruleId: 'fixture-rule', line: 7, evidenceRef: 'result-0-secret-1' }],
        '0.69.3',
        job.leaseToken,
      ),
      true,
    );
    const before = {
      status: f.service.status(identity, f.scanId),
      results: f.service.results(identity, f.scanId, undefined, undefined),
      events: f.ledger.events(f.scanId, identity.subject, null),
    };
    assert.equal(before.status.state, 'completed');
    assert.equal(before.results.findings.length, 1);
    assert.equal(before.results.findings[0].findingId, 'secret-0-1');
    f.reopen();
    assert.deepEqual(
      {
        status: f.service.status(identity, f.scanId),
        results: f.service.results(identity, f.scanId, undefined, undefined),
        events: f.ledger.events(f.scanId, identity.subject, null),
      },
      before,
    );
    const replay = f.sink();
    f.service.events(identity, f.scanId, String(queued.id), replay.response);
    assert.deepEqual(
      replay.events.map((event) => event.state),
      ['running', 'completed'],
    );
    assert.deepEqual(
      replay.events.map((event) => event.id),
      before.events!.slice(1).map((event) => event.id),
    );
    assert.equal(replay.ended, true);
    assert.deepEqual(replay.headers, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    }); // Header contract only, not an nginx run.
    const exhausted = f.sink();
    f.service.events(identity, f.scanId, String(replay.events.at(-1)!.id), exhausted.response);
    assert.deepEqual(exhausted.events, []);
    assert.equal(exhausted.ended, true);
  } finally {
    f.close();
  }
});

test('R6 disconnect after queued cursor then cancellation replays only later durable events', () => {
  const f = setup();
  try {
    const first = f.sink();
    f.service.events(identity, f.scanId, undefined, first.response);
    assert.deepEqual(
      first.events.map((event) => event.state),
      ['queued'],
    );
    const cursor = first.events[0].id;
    first.emit('close');
    const job = f.ledger.claim()!;
    assert.equal(job.scanId, f.scanId);
    assert.equal(f.ledger.cancel(f.scanId, identity.subject), 'cancelled');
    const replay = f.sink();
    f.service.events(identity, f.scanId, String(cursor), replay.response);
    assert.deepEqual(
      replay.events.map((event) => event.state),
      ['running', 'cancelled'],
    );
    assert.ok(
      replay.events.every(
        (event) => event.id > cursor && event.percent === null && event.scanId === f.scanId,
      ),
    );
    assert.equal(replay.ended, true);
    assert.equal(f.service.status(identity, f.scanId).state, 'cancelled');
    assert.equal(f.service.results(identity, f.scanId, undefined, undefined).coverage, null);
  } finally {
    f.close();
  }
});

test('R5/R6 idle session revocation closes stream on next poll without leaking guard diagnostics', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const f = setup();
  let revoked = false;
  try {
    const response = f.sink();
    f.service.events(identity, f.scanId, undefined, response.response, (action) => {
      if (revoked) {
        throw new Error('private-fixture-session-diagnostic');
      }

      return action();
    });
    assert.equal(response.ended, false);
    revoked = true;
    t.mock.timers.tick(1000);
    assert.equal(response.ended, true);
    assert.doesNotMatch(response.text, /private-fixture-session/);
    const closedBytes = response.text;
    t.mock.timers.tick(5000);
    assert.equal(response.text, closedBytes);
    const replacements = Array.from({ length: 6 }, () => f.sink());
    for (const next of replacements) {
      f.service.events(identity, f.scanId, undefined, next.response);
      assert.equal(next.ended, false);
    }
  } finally {
    f.close();
  }
});

test('R6/R10 backpressure and repeated disconnects release bounded per-subject stream slots', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const f = setup();
  try {
    for (let index = 0; index < 20; index++) {
      const slow = f.sink();
      slow.slow = true;
      f.service.events(identity, f.scanId, undefined, slow.response);
      assert.equal(slow.ended, true);
      assert.equal(slow.chunks.length, 1);
      slow.emit('close');
      slow.emit('close'); // Cleanup must be idempotent.
    }
    const open = Array.from({ length: 6 }, () => f.sink());
    for (const next of open) {
      f.service.events(identity, f.scanId, undefined, next.response);
    }
    const full = f.sink();
    assert.throws(
      () => f.service.events(identity, f.scanId, undefined, full.response),
      (error) =>
        typeof error === 'object' &&
        error !== null &&
        'getStatus' in error &&
        (error as { getStatus(): number }).getStatus() === 429,
    );
    assert.equal(full.status, 0);
    open[0].emit('close');
    open[0].emit('close');
    const replacement = f.sink();
    f.service.events(identity, f.scanId, undefined, replacement.response);
    assert.equal(replacement.ended, false);
    t.mock.timers.tick(120_000);
    assert.ok([...open.slice(1), replacement].every((response) => response.ended));
    const afterDeadline = f.sink();
    f.service.events(identity, f.scanId, undefined, afterDeadline.response);
    assert.equal(afterDeadline.ended, false);
  } finally {
    f.close();
  }
});

test('R6 malformed and foreign cursors fail before SSE headers and do not consume quota', () => {
  const f = setup();
  try {
    for (const cursor of ['', '01', '-1', '1.5', '9007199254740992', ['1', '2']]) {
      const invalid = f.sink();
      assert.throws(() => f.service.events(identity, f.scanId, cursor, invalid.response));
      assert.equal(invalid.status, 0);
      assert.equal(invalid.text, '');
    }
    const foreign = f.sink();
    assert.throws(() =>
      f.service.events(
        { subject: 'fixture-bob', scope: ['scan:create'] },
        f.scanId,
        undefined,
        foreign.response,
      ),
    );
    assert.equal(foreign.status, 0);
    assert.equal(foreign.text, '');
    for (let index = 0; index < 6; index++) {
      const response = f.sink();
      f.service.events(identity, f.scanId, undefined, response.response);
      assert.equal(response.status, 200);
    }
  } finally {
    f.close();
  }
});

test('R6 simulated ledger outage after headers is sanitized and releases stream slot', () => {
  const f = setup();
  const events = f.ledger.events.bind(f.ledger);
  let reads = 0;
  try {
    f.ledger.events = (...args: Parameters<ScanLedger['events']>) => {
      if (++reads === 2) {
        throw new Error('private-fixture-db-path');
      }

      return events(...args);
    };
    const response = f.sink();
    f.service.events(identity, f.scanId, undefined, response.response);
    assert.equal(response.ended, true);
    assert.match(response.text, /event: error\ndata: {"errorCode":"SCANNER_UNAVAILABLE"}/);
    assert.doesNotMatch(response.text, /private-fixture-db-path/);
    f.ledger.events = events;
    for (let index = 0; index < 6; index++) {
      const next = f.sink();
      f.service.events(identity, f.scanId, undefined, next.response);
      assert.equal(next.ended, false);
    }
  } finally {
    f.close();
  }
});
