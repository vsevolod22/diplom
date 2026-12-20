import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { connect } from 'node:net';
import dns from 'node:dns';
import { join } from 'node:path';
import {
  fixture,
  target,
  rawInspect,
  ipcCredential,
  dispatchKey,
  canary,
} from './release-capture-fixture.mjs';
import { offlineSockets } from './release-capture-offline.js';
import { validateCaptureHash } from '../../api/src/runtime/runtime-evidence.js';
import { createHistoricalPackage } from '../../runtime/src/operator-package.js';
import { dispatchPermit } from '../../runtime/src/dispatch-permit.js';
import { EXCLUSIONS, type Report } from '../../runtime/src/contract.js';
import type { DispatchAck, LiveIntent } from '../../runtime/src/live-port.js';
import { Broker } from '../src/broker.js';
import { AuditBuffer } from '../src/audit.js';
import { verifyPrivateBoundary } from '../src/boundary.js';
import { PolicyStore } from '../src/policy.js';
import { project } from '../src/projection.js';
import { createIngress, listenPrivate } from '../src/ingress.js';
import { A, fixtureState, request, route } from './support.js';
import { barrier } from './harness.js';

type Fixture = Awaited<ReturnType<typeof fixture>>;
function sorted(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(sorted).join(',')}]`;
  }

  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;

    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${sorted(object[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value);
}

function hash(value: { hash: string }, domain = '') {
  const { hash: expected, ...body } = value;
  assert.equal(
    expected,
    createHash('sha256')
      .update(domain + sorted(body))
      .digest('hex'),
  );
}

const body = (consentId: string) => ({
  idempotencyKey: randomBytes(16).toString('hex'),
  consentId,
  targetId: target.targetId,
});
async function capture(f: Fixture) {
  const payload = body(await f.consent());
  const result = await f.wire('/captures', payload);
  assert.equal(result.status, 202);
  await f.api.settled();
  const receipt = result.body as { captureId: string; created: boolean };
  const detail = await f.wire(`/captures/${receipt.captureId}`);
  assert.equal(detail.status, 200);

  return { payload, receipt, report: detail.body as Report, text: detail.text };
}

function zero(f: Fixture) {
  assert.equal(f.engine.dispatches, 0);
  assert.equal(f.calls.length, 0);
  assert.equal(f.intents.length, 0);
  assert.deepEqual(f.journalEvents, []);
}

function ipc(
  f: Fixture,
  job: unknown,
  options: { credential?: string; method?: string; path?: string } = {},
) {
  return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    const bytes = Buffer.from(JSON.stringify(job));
    const req = httpRequest(
      {
        socketPath: f.ipcPath,
        path: options.path ?? '/runtime-job-v1',
        method: options.method ?? 'POST',
        agent: false,
        headers: {
          Host: 'runtime-caller',
          Authorization: `Bearer ${options.credential ?? ipcCredential}`,
          'Content-Type': 'application/json',
          'Content-Length': bytes.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (b: Buffer) => chunks.push(b));
        res.on('error', reject);
        res.on('end', () => {
          try {
            const text = Buffer.concat(chunks).toString();
            assert.doesNotMatch(text, new RegExp(canary));
            resolve({ status: res.statusCode!, body: JSON.parse(text) });
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.setTimeout(7000, () => req.destroy(new Error('test_ipc_deadline')));
    req.on('error', reject);
    req.end(bytes);
  });
}

test(
  'release-capture MOCK-qualified full HTTP -> IPC -> durable journal -> broker -> fake API1.47: closed evidence, hashes, replay and reopen',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const platform = process.platform;
    const f = await fixture();
    try {
      const { payload, receipt, report, text } = await capture(f);
      assert.equal(receipt.created, true);
      assert.equal(report.mode, 'broker-capture');
      assert.equal(report.state, 'completed');
      assert.ok(report.evidence);
      validateCaptureHash(report.evidence);
      hash(report.evidence, 'runtime-capture-v1\n');
      hash(report.evidence.snapshot);
      assert.deepEqual(
        Object.keys(report.evidence).sort(),
        [
          'schemaVersion',
          'snapshot',
          'startedAt',
          'endedAt',
          'running',
          'imageConfigDigest',
          'imageSemantics',
          'binding',
          'hash',
        ].sort(),
      );
      assert.equal(report.evidence.snapshot.containerId, target.containerId);
      assert.deepEqual(report.evidence.snapshot.context, { id: target.context, version: 1 });
      assert.deepEqual(report.evidence.binding, {
        nonce: f.intents[0].nonce,
        consentId: payload.consentId,
        authorityEpoch: f.intents[0].epoch,
      });
      const facts = report.evidence.snapshot.facts;
      assert.equal(facts.privileged, true);
      assert.equal(facts.readonlyRootfs, false);
      assert.ok(facts.namespaces && typeof facts.namespaces === 'object');
      assert.ok(facts.mounts && typeof facts.mounts === 'object');
      assert.equal('user' in facts.namespaces && facts.namespaces.user, 'unknown');
      assert.equal('network' in facts.namespaces && facts.namespaces.network, 'host');
      assert.equal('socketPresent' in facts.mounts && facts.mounts.socketPresent, true);
      assert.deepEqual(facts.security, { seccomp: 'unconfined', apparmor: 'custom' });
      assert.deepEqual(facts.ports, [{ port: 443, protocol: 'tcp', published: true }]);
      assert.deepEqual(report.exclusions, EXCLUSIONS);
      assert.deepEqual(report.links, []);
      assert.equal(f.imageCalls(), 0);
      assert.deepEqual(f.calls, [{ method: 'GET', path: `/v1.47/containers/${target.containerId}/json` }]);
      assert.equal(f.engine.dispatches, 1);
      assert.deepEqual(f.acks, ['dispatched']);
      assert.deepEqual(f.journalEvents, ['consumed', 'dispatched', 'settled']);
      assert.equal(f.journal().state(f.intents[0]), 'settled');
      assert.doesNotMatch(
        text,
        /"(?:Env|Labels|Cmd|Entrypoint|Name|LogPath|Source|Destination|HostIp|HostPort|Unknown)"/,
      );
      assert.doesNotMatch((await f.wire('/captures')).text, new RegExp(canary));
      assert.equal((await f.wire(`/captures/${receipt.captureId}/results`)).text, text);
      f.raw(rawInspect(false));
      assert.deepEqual((await f.wire('/captures', payload)).body, {
        captureId: receipt.captureId,
        created: false,
      });
      assert.equal((await f.wire(`/captures/${receipt.captureId}`)).text, text);
      const restarted = await f.restartCaller();
      assert.equal(f.journal().state(f.intents[0]), 'settled');
      const acks: DispatchAck[] = [];
      await assert.rejects(
        restarted.inspect(f.intents[0], new AbortController().signal, (ack) => acks.push(ack)),
        /NOT_AUTHORIZED/,
      );
      assert.deepEqual(acks, ['aborted']);
      assert.equal(f.engine.dispatches, 1);
      assert.equal(f.calls.length, 1);
      f.assertNoPersistedSecrets();
      assert.deepEqual(await f.reopenReport(receipt.captureId), report);
      f.assertNoPersistedSecrets();
      assert.ok(f.forbidden.every((path) => !existsSync(path)));
    } finally {
      await f.cleanup();
      assert.equal(process.platform, platform);
      assert.equal(existsSync(f.dir), false);
    }
  },
);

test(
  'release-capture HTTP closed DTO denies caller-selected path/method/endpoint/scope/identity and wrong target before IPC; positive control dispatches once',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const f = await fixture();
    try {
      const payload = body(await f.consent());
      for (const extra of [
        { path: '/containers/create' },
        { method: 'POST' },
        { endpoint: 'unix:///never-owned/e' },
        { scope: 'container:exec' },
        { brokerSubject: 'forged' },
        { containerId: '9'.repeat(64) },
      ]) {
        const denied = await f.wire('/captures', { ...payload, ...extra });
        assert.equal(denied.status, 400);
        assert.deepEqual(denied.body, { errorCode: 'INVALID_RUNTIME_INPUT' });
        zero(f);
      }
      assert.equal((await f.wire('/captures', { ...payload, targetId: '9'.repeat(32) })).status, 403);
      zero(f);
      assert.equal(
        (await f.wire('/captures', payload, { Cookie: `demo_session=${'x'.repeat(43)}` })).status,
        403,
      );
      zero(f);
      const result = await f.wire('/captures', payload);
      assert.equal(result.status, 202);
      await f.api.settled();
      assert.equal(f.engine.dispatches, 1);
      assert.equal(f.calls.length, 1);
    } finally {
      await f.cleanup();
    }
  },
);

test(
  'release-capture HTTP authentication/Origin refusals and historical/revoked consent never reach caller journal or Engine',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const f = await fixture();
    try {
      const payload = body('e'.repeat(32));
      for (const [headers, status] of [
        [{ Cookie: '' }, 401],
        [{ Origin: 'https://foreign.invalid' }, 403],
        [{ Authorization: 'Bearer synthetic' }, 400],
      ] as const) {
        assert.equal((await f.wire('/captures', payload, headers)).status, status);
        zero(f);
      }
      const historical = await f.consent('imported-historical');
      assert.equal((await f.wire('/captures', body(historical))).status, 403);
      zero(f);
      const revoked = await f.consent();
      assert.equal((await f.wire(`/consents/${revoked}/revoke`, {})).status, 200);
      assert.equal((await f.wire('/captures', body(revoked))).status, 403);
      zero(f);
    } finally {
      await f.cleanup();
    }
  },
);

test(
  'release-capture MOCK-qualified IPC allowlist, whole-intent permit and closed job reject independently before dispatch with a fresh positive control',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const f = await fixture();
    try {
      const consentId = await f.consent();
      const intent: LiveIntent = {
        ...f.store().authority(f.owner, consentId, 'broker-capture'),
        captureId: randomBytes(16).toString('hex'),
        attempt: 1,
      };
      const job = { kind: 'capture', intent, permit: dispatchPermit(intent, dispatchKey) };
      for (const options of [
        { credential: '0'.repeat(64) },
        { method: 'GET' },
        { path: '/runtime-job-v1/exec' },
      ]) {
        assert.equal((await ipc(f, job, options)).status, 403);
        zero(f);
      }
      for (const bad of [
        { ...job, path: '/containers/create' },
        { ...job, kind: 'exec' },
        { ...job, permit: '0'.repeat(64) },
        { ...job, intent: { ...intent, path: '/containers/create' } },
        ...[
          { ...intent, subject: 'foreign-owner' },
          { ...intent, brokerSubject: 'foreign-broker' },
          { ...intent, target: { ...target, containerId: '9'.repeat(64) } },
          { ...intent, target: { ...target, context: 'wrong-context' } },
          { ...intent, target: { ...target, contextVersion: 2 } },
          { ...intent, target: { ...target, version: 2 } },
          { ...intent, expiresAt: Date.now() - 1 },
        ].map((changed) => ({ ...job, intent: changed, permit: dispatchPermit(changed, dispatchKey) })),
        // Stale permit for a syntactically valid changed intent must not consume its journal slot.
        { ...job, intent: { ...intent, captureId: '9'.repeat(32) } },
      ]) {
        const denied = await ipc(f, bad);

        if (denied.status === 403) {
          assert.deepEqual(denied.body, { error: 'NOT_AUTHORIZED' });
        } else {
          assert.equal(denied.status, 200);
          assert.deepEqual(denied.body, { ack: 'aborted', reason: 'NOT_AUTHORIZED' });
        }

        zero(f);
        assert.equal(f.journal().state(intent), undefined);
      }
      const accepted = await ipc(f, job);
      assert.equal(accepted.status, 200);
      assert.equal((accepted.body as { ack: string }).ack, 'dispatched');
      assert.equal(f.engine.dispatches, 1);
      assert.equal(f.calls.length, 1);
      assert.equal(f.journal().state(intent), 'settled');
      const replay = await ipc(f, job);
      assert.deepEqual(replay.body, { ack: 'aborted', reason: 'NOT_AUTHORIZED' });
      assert.equal(f.engine.dispatches, 1);
      f.assertNoPersistedSecrets();
    } finally {
      await f.cleanup();
    }
  },
);

for (const [label, alter, reason] of [
  [
    'stopped',
    (raw: ReturnType<typeof rawInspect>) => ({ ...raw, State: { Running: false, Error: canary } }),
    'TARGET_NOT_RUNNING',
  ],
  [
    'string-running',
    (raw: ReturnType<typeof rawInspect>) => ({ ...raw, State: { Running: 'true', Error: canary } }),
    'INVALID_RUNTIME_INPUT',
  ],
  [
    'missing-running',
    (raw: ReturnType<typeof rawInspect>) => ({ ...raw, State: { Running: undefined, Error: canary } }),
    'INVALID_RUNTIME_INPUT',
  ],
  [
    'wrong-full-id',
    (raw: ReturnType<typeof rawInspect>) => ({ ...raw, Id: '9'.repeat(64) }),
    'INVALID_RUNTIME_INPUT',
  ],
] as const) {
  test(
    `release-capture MOCK-qualified ${label}: one same-response inspect, typed failure, no published evidence or retry`,
    { timeout: 20000 },
    async (t) => {
      offlineSockets(t);
      const f = await fixture();
      try {
        f.raw(alter(rawInspect()));
        const result = await capture(f);
        assert.equal(result.report.state, 'failed');
        assert.equal(result.report.reason, reason);
        assert.equal(result.report.evidence, null);
        assert.equal(f.engine.dispatches, 1);
        assert.equal(f.calls.length, 1);
        assert.deepEqual(f.acks, ['dispatched']);
        assert.equal(f.journal().state(f.intents[0]), 'settled');
        assert.deepEqual((await f.wire('/captures', result.payload)).body, {
          captureId: result.receipt.captureId,
          created: false,
        });
        assert.equal(f.calls.length, 1);
        f.assertNoPersistedSecrets();
      } finally {
        await f.cleanup();
      }
    },
  );
}

test(
  'release-capture MOCK-qualified unqualified image semantics stay unknown; no image/CVE/manifest linkage is invented',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const f = await fixture({ imageSemantics: false });
    try {
      const { report } = await capture(f);
      assert.equal(report.state, 'completed');
      assert.ok(report.evidence);
      assert.equal(report.evidence.imageConfigDigest, null);
      assert.equal(report.evidence.imageSemantics, 'unknown');
      assert.deepEqual(report.links, []);
      assert.equal(f.imageCalls(), 0);
      assert.equal(f.calls.length, 1);
      hash(report.evidence, 'runtime-capture-v1\n');
      f.assertNoPersistedSecrets();
    } finally {
      await f.cleanup();
    }
  },
);

test(
  'release-capture MOCK-qualified qualification lost after actual fake-Engine dispatch withholds publication and durably retains indeterminate outcome',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const f = await fixture();
    const gate = barrier();
    try {
      f.holdResponse(gate.wait);
      const result = await f.wire('/captures', body(await f.consent()));
      assert.equal(result.status, 202);
      await gate.entered;
      assert.equal(f.calls.length, 1);
      assert.equal(f.journal().state(f.intents[0]), 'dispatched');
      f.current(false);
      gate.release();
      await f.api.settled();
      const id = (result.body as { captureId: string }).captureId;
      const report = (await f.wire(`/captures/${id}`)).body as Report;
      assert.equal(report.state, 'failed');
      assert.equal(report.reason, 'INDETERMINATE');
      assert.equal(report.evidence, null);
      assert.equal(f.journal().state(f.intents[0]), 'indeterminate');
      assert.equal(f.api.capabilities().liveCapture, false);
      assert.equal(f.calls.length, 1);
      assert.equal(f.engine.dispatches, 1);
      await f.restartCaller();
      assert.equal(f.journal().state(f.intents[0]), 'indeterminate');
      f.assertNoPersistedSecrets();
      assert.deepEqual(await f.reopenReport(id), report);
    } finally {
      gate.release();
      await f.cleanup();
    }
  },
);

test(
  'release-capture MOCK-qualified HTTP revoke after fake-Engine dispatch commits the local fence before response and survives caller reopen',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const f = await fixture();
    const gate = barrier();
    let committed!: () => void;
    const localFence = new Promise<void>((resolve) => {
      committed = resolve;
    });
    try {
      const store = f.store();
      const revoke = store.revoke.bind(store);
      t.mock.method(store, 'revoke', (...args: Parameters<typeof store.revoke>) => {
        const result = revoke(...args);
        committed();

        return result;
      });
      f.holdResponse(gate.wait);
      const payload = body(await f.consent());
      const admitted = await f.wire('/captures', payload);
      assert.equal(admitted.status, 202);
      const id = (admitted.body as { captureId: string }).captureId;
      await gate.entered;
      assert.equal(f.calls.length, 1);
      assert.equal(f.journal().state(f.intents[0]), 'dispatched');
      const revoking = f.wire(`/consents/${payload.consentId}/revoke`, {});
      await localFence;
      const fenced = store.read(f.owner, id);
      assert.equal(fenced.state, 'failed');
      assert.equal(fenced.reason, 'NOT_AUTHORIZED');
      assert.equal(fenced.evidence, null);
      gate.release();
      assert.equal((await revoking).status, 200);
      await f.api.settled();
      assert.deepEqual((await f.wire(`/captures/${id}`)).body, fenced);
      assert.equal(f.engine.dispatches, 1);
      assert.equal(f.calls.length, 1);
      assert.equal(f.journal().revoked(f.intents[0]), true);
      const restarted = await f.restartCaller();
      assert.equal(f.journal().revoked(f.intents[0]), true);
      const acks: DispatchAck[] = [];
      await assert.rejects(
        restarted.inspect(f.intents[0], new AbortController().signal, (ack) => acks.push(ack)),
        /NOT_AUTHORIZED/,
      );
      assert.deepEqual(acks, ['aborted']);
      assert.equal(f.calls.length, 1);
      f.assertNoPersistedSecrets();
      assert.deepEqual(await f.reopenReport(id), fenced);
    } finally {
      gate.release();
      await f.cleanup();
    }
  },
);

test(
  'release-capture DEFAULT-OFF real HTTP historical import succeeds without IPC/Engine; import is never live capture qualification',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const platform = process.platform;
    const f = await fixture({ qualified: false });
    try {
      const caps = (await f.wire('/capabilities')).body as {
        historicalImport: boolean;
        liveCapture: boolean;
        liveReason: string;
      };
      assert.equal(caps.historicalImport, true);
      assert.equal(caps.liveCapture, false);
      assert.equal(caps.liveReason, 'QUALIFICATION_MISSING');
      assert.equal(existsSync(f.ipcPath), false);
      assert.equal(process.platform, platform);
      const consentId = await f.consent('imported-historical');
      const a = f.store().authority(f.owner, consentId, 'imported-historical');
      const snapshot = project(
        rawInspect(),
        {
          epoch: a.epoch,
          subject: f.owner,
          id: target.containerId,
          grantVersion: 1,
          context: {
            id: target.context,
            version: 1,
            transport: 'unix',
            endpoint: f.enginePath,
            apiVersion: '1.47',
          },
        },
        Date.now(),
      );
      const packet = createHistoricalPackage(
        {
          snapshot,
          startedAt: snapshot.observedAt,
          running: true,
          imageConfigDigest: null,
          imageSemantics: 'unknown',
          subject: f.owner,
          targetId: target.targetId,
          targetVersion: 1,
          consentId,
          nonce: a.nonce,
          authorityEpoch: a.epoch,
          signerId: f.enrollment.signerId,
        },
        f.keys.privateKey,
      );
      const imported = await f.wire('/imports', { idempotencyKey: '8'.repeat(32), package: packet });
      assert.equal(imported.status, 202);
      await f.api.settled();
      const id = (imported.body as { captureId: string }).captureId;
      const report = (await f.wire(`/captures/${id}`)).body as Report;
      assert.equal(report.state, 'completed');
      assert.equal(report.mode, 'imported-historical');
      assert.ok(report.evidence);
      const denied = await f.wire('/captures', body(await f.consent()));
      assert.equal(denied.status, 403);
      assert.deepEqual(denied.body, { errorCode: 'QUALIFICATION_MISSING' });
      assert.equal(f.api.capabilities().liveCapture, false);
      zero(f);
      f.assertNoPersistedSecrets();
      assert.deepEqual(await f.reopenReport(id), report);
    } finally {
      await f.cleanup();
    }
  },
);

test(
  'release-capture broker default-off and private HTTP exec/create/export denials: zero fake-transport calls, positive control after every denial',
  { timeout: 20000 },
  async (t) => {
    offlineSockets(t);
    const f = await fixture({ qualified: false });
    const policy = new PolicyStore();
    policy.replace(fixtureState(f.enginePath));
    let dispatches = 0;
    const engine = {
      inspect: async (_pin: unknown, _signal: AbortSignal, _limits: unknown, dispatched: () => void) => {
        dispatches++;
        dispatched();

        return Buffer.from(JSON.stringify({ ...rawInspect(), Id: A }));
      },
    };
    const audit = new AuditBuffer();
    const options = {
      policy,
      engine,
      audit,
      boundary: verifyPrivateBoundary(f.dir, f.enginePath),
      clock: { wall: () => 100000, mono: () => 0 },
    };
    const disabled = new Broker(options);
    assert.deepEqual(await disabled.handle(request(), new AbortController().signal), {
      status: 'not_authorized',
    });
    assert.equal(dispatches, 0);
    assert.equal(audit.drain()[0].reason, 'disabled');
    let tick = 0;
    const broker = new Broker({ ...options, enabled: true, clock: { wall: () => 100000, mono: () => tick } });
    const ingress = createIngress(broker);
    const socket = join(f.dir, 'b');
    try {
      await listenPrivate(ingress, socket);
      const raw = (path: string, method: string) =>
        new Promise<string>((resolve, reject) => {
          const s = connect(socket);
          const chunks: Buffer[] = [];
          s.on('connect', () =>
            s.write(
              `${method} ${path} HTTP/1.1\r\nHost: broker\r\nAuthorization: Bearer ${'c'.repeat(64)}\r\nX-Broker-Grant: grant-a\r\nConnection: close\r\n\r\n`,
            ),
          );
          s.on('data', (b: Buffer) => chunks.push(b));
          s.on('close', () => resolve(Buffer.concat(chunks).toString()));
          s.on('error', (e: NodeJS.ErrnoException) =>
            ['ECONNRESET', 'EPIPE'].includes(e.code ?? '') ? resolve('') : reject(e),
          );
          s.setTimeout(7000, () => s.destroy(new Error('test_broker_deadline')));
        });
      for (const [operation, method, forbidden] of [
        ['exec', 'POST', `/containers/${A}/exec`],
        ['create', 'POST', '/containers/create'],
        ['export', 'GET', `/containers/${A}/export`],
      ]) {
        for (const path of [forbidden, `${route()}/${operation}`]) {
          tick += 60000;
          const before: number = dispatches;
          assert.doesNotMatch(await raw(path, method), /"checked"/);
          assert.equal(dispatches, before);
          const denied = audit.drain();
          assert.ok(denied.length > 0);
          assert.ok(denied.every((r) => r.dispatched === false));
          assert.equal(broker.active, 0);
          assert.equal(audit.reservations, 0);
          tick += 60000;
          assert.match(await raw(route(), 'GET'), /"checked"/);
          assert.equal(dispatches, before + 1);
          assert.doesNotMatch(JSON.stringify(audit.drain()), new RegExp(canary));
        }
      }
      assert.equal(dispatches, 6);
      zero(f);
    } finally {
      if (ingress.listening) {
        ingress.closeAllConnections();
        await new Promise<void>((r) => ingress.close(() => r()));
      }

      await f.cleanup();
    }
  },
);

test('release-capture offline guard refuses TCP, DNS, fetch and unowned socket paths before opening a connection', async (t) => {
  offlineSockets(t);
  assert.throws(() => connect(1, '127.0.0.1'), /forbids TCP/);
  assert.throws(() => connect('/never-owned/e'), /AssertionError/);
  assert.throws(() => dns.lookup('release-capture.invalid', () => {}), /forbids DNS/);
  assert.throws(() => fetch('https://release-capture.invalid'), /forbids DNS\/fetch/);
});
