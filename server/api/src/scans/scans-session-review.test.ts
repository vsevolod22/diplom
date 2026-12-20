import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import { ScanLedger } from '../ledger/ledger.js';
import type { LedgerStore } from '../ledger/ledger-store.js';
import type { OciResolver } from '../oci/oci-resolver.js';
import type { AuthStore } from '../auth/auth.store.js';
import { ScansService } from './scans.service.js';
import { BrowserScansController } from './browser-scans.controller.js';
import { parseScanRequest } from './scan-request.js';

const owner = { subject: 'synthetic-owner', scope: ['scan:create', 'scan:list', 'scan:read'] };
const body = {
  imageReference: 'registry-1.docker.io/library/alpine:3.20',
  checks: ['secret'],
  scope: 'image',
  idempotencyKey: 'review-session-key',
};
const pinned = {
  registry: 'registry-1.docker.io',
  repository: 'library/alpine',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
} as const;
const status = (code: number) => (error: unknown) =>
  error instanceof HttpException && error.getStatus() === code;
class Output extends EventEmitter {
  chunks: string[] = [];
  ended = false;
  destroyed = false;
  setHeader() {
    return this;
  }
  writeHead() {
    return this;
  }
  write(chunk: string) {
    this.chunks.push(chunk);

    return true;
  }
  end() {
    this.ended = true;
    this.emit('close');

    return this;
  }
  asResponse() {
    return this as unknown as ServerResponse;
  }
}
function browser(t: TestContext, service: ScansService) {
  const env = {
    AUTH_ORIGIN: 'http://127.0.0.1:8081',
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
  let valid = true,
    generation = 1,
    guardedActions = 0;
  const snapshots = new WeakMap<object, number>();
  const store = {
    userForToken() {
      return valid ? { id: owner.subject } : null;
    },
    sessionForToken() {
      if (!valid) {
        return null;
      }

      const snapshot = Object.freeze({ subject: owner.subject, generation });
      snapshots.set(snapshot, generation);

      return snapshot;
    },
    guardSession<T>(snapshot: object, action: () => T) {
      if (!valid || snapshots.get(snapshot) !== generation) {
        throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
      }

      guardedActions++;

      return action();
    },
  } as unknown as AuthStore;
  const req = {
    headers: {
      cookie: 'demo_session=synthetic',
      origin: env.AUTH_ORIGIN,
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(JSON.stringify(body))),
    },
    socket: { remoteAddress: '127.0.0.1' },
  };

  return {
    controller: new BrowserScansController(store, service, 'http://127.0.0.1:8081'),
    req,
    revoke() {
      valid = false;
    },
    replace() {
      valid = true;
      generation++;
    },
    guardedActions: () => guardedActions,
  };
}

test('review: browser revoke during registry inspection must prevent enqueue while JWT service callers remain supported', async (t) => {
  const ledger = new ScanLedger(':memory:');
  t.after(() => ledger.close());
  let revoke = () => {},
    resolutions = 0;
  class Ready extends ScansService {
    protected override async readiness() {
      return true;
    }
  }
  const service = new Ready(
    { ledger } as LedgerStore,
    {
      async resolvePublicAlpine() {
        resolutions++;
        revoke();

        return pinned;
      },
    } as unknown as OciResolver,
  );
  const f = browser(t, service);
  revoke = f.revoke;
  await assert.rejects(f.controller.create(f.req, body, new Output().asResponse()), status(401));
  assert.equal(ledger.pending().length, 0);
  assert.equal(resolutions, 1);
});

test('review: revoked browser SSE closes before publishing a later committed event', async (t) => {
  const ledger = new ScanLedger(':memory:');
  t.after(() => ledger.close());
  const { scanId } = ledger.enqueue({
    ...pinned,
    subject: owner.subject,
    idempotencyKey: 'review-events',
    checks: '["secret"]',
  });
  const service = new ScansService({ ledger } as LedgerStore, {} as OciResolver),
    f = browser(t, service),
    output = new Output();
  t.after(() => output.end());
  f.controller.events(f.req, scanId, output.asResponse());
  const before = output.chunks.join('');
  assert.match(before, /"state":"queued"/);
  f.revoke();
  ledger.claim();
  await new Promise((resolve) => setTimeout(resolve, 1150));
  assert.equal(output.ended, true);
  assert.equal(output.chunks.join(''), before);
});

test('review: same-owner session replacement during inspect never substitutes original commit authority', async (t) => {
  const ledger = new ScanLedger(':memory:');
  t.after(() => ledger.close());
  let replace = () => {};
  class Ready extends ScansService {
    protected override async readiness() {
      return true;
    }
  }
  const service = new Ready(
    { ledger } as LedgerStore,
    {
      async resolvePublicAlpine() {
        replace();

        return pinned;
      },
    } as unknown as OciResolver,
  );
  const f = browser(t, service);
  replace = f.replace;
  await assert.rejects(f.controller.create(f.req, body, new Output().asResponse()), status(401));
  assert.equal(ledger.pending().length, 0);
});

test('browser cancellation requires the original session at commit', (t) => {
  const ledger = new ScanLedger(':memory:');
  t.after(() => ledger.close());
  const { scanId } = ledger.enqueue({
    ...pinned,
    subject: owner.subject,
    idempotencyKey: 'cancel-session',
    checks: '["secret"]',
  });
  const service = new ScansService({ ledger } as LedgerStore, {} as OciResolver);
  const f = browser(t, service);
  const cancel = service.cancel.bind(service);
  const calls = t.mock.method(service, 'cancel', (...args: Parameters<ScansService['cancel']>) => {
    f.replace();

    return cancel(...args);
  });
  const before = ledger.events(scanId, owner.subject, null);

  assert.throws(() => f.controller.cancel(f.req, scanId, {}), status(401));
  assert.equal(ledger.state(scanId, owner.subject), 'queued');
  assert.deepEqual(ledger.events(scanId, owner.subject, null), before);

  calls.mock.restore();
  assert.deepEqual(f.controller.cancel(f.req, scanId, {}), { scanId, state: 'cancelled' });
  assert.equal(f.guardedActions(), 1);
});

test('review: idle revoked SSE releases every subject slot; replacement session can reopen without leaked publication', async (t) => {
  const ledger = new ScanLedger(':memory:');
  t.after(() => ledger.close());
  const { scanId } = ledger.enqueue({
    ...pinned,
    subject: owner.subject,
    idempotencyKey: 'review-idle',
    checks: '["secret"]',
  });
  const service = new ScansService({ ledger } as LedgerStore, {} as OciResolver),
    f = browser(t, service);
  const outputs = Array.from({ length: 6 }, () => new Output());
  t.after(() => outputs.forEach((output) => output.end()));
  for (const output of outputs) {
    f.controller.events(f.req, scanId, output.asResponse());
  }
  const before = outputs.map((output) => output.chunks.join(''));
  f.revoke();
  await new Promise((resolve) => setTimeout(resolve, 1150));
  for (let i = 0; i < outputs.length; i++) {
    assert.equal(outputs[i].ended, true);
    assert.equal(outputs[i].chunks.join(''), before[i]);
  }
  f.replace();
  const reopened = new Output();
  t.after(() => reopened.end());
  assert.doesNotThrow(() => f.controller.events(f.req, scanId, reopened.asResponse()));
  assert.match(reopened.chunks.join(''), /"state":"queued"/);
  assert.ok(f.guardedActions() > 0);
});

test('review: committed vuln replay bypasses disabled admission and expensive reads, but conflicts and fresh work still fail closed', async (t) => {
  const previous = process.env.SCAN_VULN_ENABLED;
  delete process.env.SCAN_VULN_ENABLED;
  t.after(() => {
    if (previous === undefined) {
      delete process.env.SCAN_VULN_ENABLED;
    } else {
      process.env.SCAN_VULN_ENABLED = previous;
    }
  });
  const ledger = new ScanLedger(':memory:');
  t.after(() => ledger.close());
  const request = { ...body, checks: ['secret', 'sbom', 'vuln'] };
  const fingerprint = parseScanRequest(request, new Set(['registry-1.docker.io'])).fingerprint;
  const committed = ledger.enqueue({
    ...pinned,
    subject: owner.subject,
    idempotencyKey: body.idempotencyKey,
    fingerprint,
    checks: JSON.stringify(request.checks),
  });
  let expensive = 0;
  class NoAdmission extends ScansService {
    protected override async readiness() {
      expensive++;

      return false;
    }
  }
  const service = new NoAdmission(
    { ledger } as LedgerStore,
    {
      async resolvePublicAlpine() {
        expensive++;

        return pinned;
      },
    } as unknown as OciResolver,
  );
  assert.equal((await service.create(owner, request)).scanId, committed.scanId);
  await assert.rejects(
    service.create(owner, { ...request, imageReference: 'registry-1.docker.io/library/alpine:latest' }),
    status(409),
  );
  await assert.rejects(service.create(owner, { ...request, idempotencyKey: 'review-new-vuln' }), status(503));
  assert.equal(expensive, 0);
  assert.equal(ledger.pending().length, 1);
});

test('review: absent ledger status and legacy secrets are sanitized503', () => {
  const missing = '00000000-0000-4000-8000-000000000001';
  const unavailable = new ScansService({ ledger: undefined } as unknown as LedgerStore, {} as OciResolver);
  for (const action of [
    () => unavailable.status(owner, missing),
    () => unavailable.results(owner, missing, undefined, undefined),
  ]) {
    assert.throws(action, (error) => {
      assert.ok(error instanceof HttpException);
      assert.equal(error.getStatus(), 503);
      assert.deepEqual(error.getResponse(), { errorCode: 'SCANNER_UNAVAILABLE' });

      return true;
    });
  }
});

test('review controls: service/JWT identity remains independent; foreign and missing scans stay404', async (t) => {
  const ledger = new ScanLedger(':memory:');
  t.after(() => ledger.close());
  const { scanId } = ledger.enqueue({
    ...pinned,
    subject: owner.subject,
    idempotencyKey: 'review-owner-first',
    checks: '["secret"]',
  });
  const service = new ScansService({ ledger } as LedgerStore, {} as OciResolver);
  const replay = { ...body, idempotencyKey: 'review-jwt-replay' };
  const fingerprint = parseScanRequest(replay, new Set(['registry-1.docker.io'])).fingerprint;
  const committed = ledger.enqueue({
    ...pinned,
    subject: owner.subject,
    idempotencyKey: replay.idempotencyKey,
    fingerprint,
    checks: '["secret"]',
  });
  assert.equal((await service.create(owner, replay)).scanId, committed.scanId);
  for (const id of [scanId, '00000000-0000-4000-8000-000000000001']) {
    const foreign = { ...owner, subject: 'synthetic-foreign' };
    assert.throws(() => service.status(foreign, id), status(404));
    assert.throws(() => service.results(foreign, id, undefined, undefined), status(404));
  }
});
