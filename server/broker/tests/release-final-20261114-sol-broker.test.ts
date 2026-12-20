import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { Broker } from '../src/broker.js';
import { AuditBuffer } from '../src/audit.js';
import { verifyPrivateBoundary } from '../src/boundary.js';
import { barrier, harness, rawRequest } from './harness.js';
import { A, B, fixtureState, inspect, request, route } from './support.js';
import { offlineUnixOnly } from './release-final-20261114-sol-offline.js';

// Synthetic values only. These tests never discover or contact a real Engine.
const canary = 'RELEASE_FINAL_SYNTHETIC_PRIVATE_CANARY';
const binding = { nonce: 'd'.repeat(64), consentId: 'e'.repeat(32), authorityEpoch: 7 };
const runtime = { binding, imageConfigSemantics: true };
function rawInspect() {
  return {
    ...inspect(),
    State: { Running: true, Error: canary },
    Image: `sha256:${'f'.repeat(64)}`,
    Name: canary,
    Config: { User: '1000', Env: [canary], Labels: { private: canary }, Cmd: [canary] },
    HostConfig: {
      ...inspect().HostConfig,
      SecurityOpt: [`seccomp=${canary}`, `apparmor=${canary}`],
      UsernsMode: '',
      PortBindings: { '443/tcp': [{ HostIp: canary, HostPort: '4242' }] },
    },
    Mounts: [{ Type: 'bind', RW: false, Source: `/${canary}/docker.sock`, Destination: `/${canary}` }],
    NetworkSettings: { IPAddress: canary },
  };
}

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

function verifyHash(value: { hash: string }, domain = '') {
  const { hash, ...body } = value;
  assert.equal(
    hash,
    createHash('sha256')
      .update(domain + sorted(body))
      .digest('hex'),
  );
}

for (const [operation, method, forbidden] of [
  ['exec', 'POST', `/containers/${A}/exec`],
  ['create', 'POST', '/containers/create'],
  ['export', 'GET', `/containers/${A}/export`],
] as const) {
  test(
    `release-final fake Unix Engine: ${operation} raw close retains both audits, positive controls recover`,
    { timeout: 10000 },
    async (t) => {
      offlineUnixOnly(t);
      const h = await harness();
      try {
        assert.equal((await h.ask()).status, 'checked');
        h.audit.drain();
        for (const path of [forbidden, route() + '/' + operation]) {
          h.refill();
          const before = [h.engine.dispatches, h.calls.length];
          assert.equal(await h.raw(rawRequest(path, method)), '');
          assert.deepEqual([h.engine.dispatches, h.calls.length], before);
          const denied = h.audit.drain();
          assert.equal(denied.length, 2);
          assert.equal(new Set(denied.map((entry) => entry.correlationId)).size, 2);
          for (const entry of denied) {
            assert.equal(entry.stage, 'admission');
            assert.equal(entry.decision, 'not_authorized');
            assert.equal(entry.reason, 'invalid_request');
            assert.equal(entry.dispatched, false);
          }
          assert.equal(h.broker.active, 0);
          assert.equal(h.audit.reservations, 0);
        }
        h.refill();
        assert.equal((await h.ask()).status, 'checked');
        assert.equal(h.engine.dispatches, 2);
        assert.deepEqual(
          h.calls.map(({ method, path }) => ({ method, path })),
          [
            { method: 'GET', path: `/v1.47/containers/${A}/json` },
            { method: 'GET', path: `/v1.47/containers/${A}/json` },
          ],
        );
      } finally {
        await h.cleanup();
      }
    },
  );
}

test(
  'release-final fake Unix Engine: wrong target/context/token, revoked/expired consent and ro-only boundary each deny before dispatch',
  { timeout: 10000 },
  async (t) => {
    offlineUnixOnly(t);
    const h = await harness();
    try {
      const cases = [
        { path: route(B) },
        { path: route(A, 'unregistered') },
        { headers: { Authorization: `Bearer ${'9'.repeat(64)}` } },
        {
          mutate: (s: ReturnType<typeof fixtureState>) => {
            s.consents[0].revoked = true;
          },
        },
        {
          mutate: (s: ReturnType<typeof fixtureState>) => {
            s.grants[0].notBefore = 99999;
            s.grants[0].expiresAt = 100000;
          },
        },
      ];
      for (const entry of cases) {
        const state = fixtureState(h.endpoint);
        entry.mutate?.(state);
        h.policy.replace(state);
        h.refill();
        h.audit.drain();
        assert.deepEqual(await h.ask(entry.path, entry.headers), { status: 'not_authorized' });
        assert.equal(h.engine.dispatches, 0);
        assert.equal(h.calls.length, 0);
        const records = h.audit.drain();
        assert.equal(records.length, 1);
        assert.equal(records[0].reason, 'authorization');
        assert.equal(records[0].dispatched, false);
      }
      h.policy.replace(fixtureState(h.endpoint));
      const audit = new AuditBuffer();
      const roOnly = new Broker({
        policy: h.policy,
        engine: h.engine,
        audit,
        enabled: true,
        // A caller's asserted path/mount is deliberately not a minted PrivateBoundary.
        boundary: { root: h.root, endpoint: h.endpoint },
        clock: { wall: () => 100000, mono: () => 0 },
      });
      assert.deepEqual(await roOnly.handle(request(), new AbortController().signal), {
        status: 'not_authorized',
      });
      assert.equal(h.engine.dispatches, 0);
      assert.equal(h.calls.length, 0);
      assert.equal(audit.drain()[0].reason, 'disabled');
      h.refill();
      assert.equal((await h.ask()).status, 'checked');
      assert.equal(h.calls.length, 1);
    } finally {
      await h.cleanup();
    }
  },
);

test(
  'release-final same-response runtime capture: closed allowlist, independent hashes/binding, immutable previous value',
  { timeout: 10000 },
  async (t) => {
    offlineUnixOnly(t);
    let raw = rawInspect();
    const h = await harness({
      handler: (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(raw));
      },
    });
    try {
      const first = await h.broker.handle(request(), new AbortController().signal, () => {}, runtime);
      assert.equal(first.status, 'checked');
      assert.ok(first.capture);
      assert.ok(first.snapshot);
      assert.deepEqual(
        Object.keys(first.capture).sort(),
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
      assert.deepEqual(first.capture.binding, binding);
      assert.equal(first.capture.snapshot, first.snapshot);
      assert.equal(first.capture.imageConfigDigest, raw.Image);
      assert.equal(first.capture.imageSemantics, 'docker-config-sha256-v1');
      assert.equal(first.capture.running, true);
      assert.equal(first.snapshot.facts.namespaces.user, 'unknown');
      assert.equal(first.snapshot.facts.mounts.socketPresent, true);
      assert.deepEqual(first.snapshot.facts.ports, [{ port: 443, protocol: 'tcp', published: true }]);
      assert.deepEqual(first.snapshot.facts.security, { seccomp: 'custom', apparmor: 'custom' });
      verifyHash(first.snapshot);
      verifyHash(first.capture, 'runtime-capture-v1\n');
      const archived = sorted(first);
      raw = {
        ...raw,
        State: { Running: false, Error: canary },
        HostConfig: { ...raw.HostConfig, Privileged: false },
      };
      h.advance(1);
      h.refill();
      const second = await h.broker.handle(request(), new AbortController().signal, () => {}, runtime);
      assert.equal(second.capture?.running, false);
      assert.equal(second.snapshot?.facts.privileged, false);
      assert.notEqual(second.capture?.hash, first.capture.hash);
      assert.equal(sorted(first), archived);
      assert.equal(first.capture.running, true);
      assert.equal(first.snapshot.facts.privileged, true);
      assert.equal(h.engine.dispatches, 2);
      assert.equal(h.calls.length, 2);
      for (const call of h.calls) {
        assert.equal(call.path, `/v1.47/containers/${A}/json`);
        assert.equal(call.headers.authorization, undefined);
        assert.equal(call.headers['x-broker-grant'], undefined);
      }
      const audit = h.audit.drain();
      assert.doesNotMatch(sorted([first, second, audit]), new RegExp(canary));
      assert.doesNotMatch(
        sorted([first, second, audit]),
        /"(?:Env|Labels|Source|Destination|HostIp|HostPort|credential)"/,
      );
      assert.equal(h.audit.reservations, 0);
    } finally {
      await h.cleanup();
    }
  },
);

test(
  'release-final runtime projection rejects nonboolean running after one GET; unqualified image semantics stay unknown',
  { timeout: 10000 },
  async (t) => {
    offlineUnixOnly(t);
    let running: unknown = 'true';
    const h = await harness({
      handler: (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ...rawInspect(), State: { Running: running } }));
      },
    });
    try {
      const failed = await h.broker.handle(request(), new AbortController().signal, () => {}, runtime);
      assert.deepEqual(failed, { status: 'failed', runtimeReason: 'INVALID_RUNTIME_INPUT' });
      assert.equal(h.engine.dispatches, 1);
      assert.equal(h.calls.length, 1);
      running = true;
      h.refill();
      const unknown = await h.broker.handle(request(), new AbortController().signal, () => {}, {
        ...runtime,
        imageConfigSemantics: false,
      });
      assert.equal(unknown.capture?.imageConfigDigest, null);
      assert.equal(unknown.capture?.imageSemantics, 'unknown');
      assert.equal(h.calls.length, 2);
      assert.doesNotMatch(sorted([failed, unknown, h.audit.drain()]), new RegExp(canary));
    } finally {
      await h.cleanup();
    }
  },
);

test(
  'release-final runtime publication fence: revoke after real fake-Engine response withholds both snapshot and capture',
  { timeout: 10000 },
  async (t) => {
    offlineUnixOnly(t);
    const gate = barrier();
    const h = await harness({
      barriers: { beforePublication: gate.wait },
      handler: (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(rawInspect()));
      },
    });
    try {
      assert.ok(verifyPrivateBoundary(h.root, h.endpoint));
      const pending = h.broker.handle(request(), new AbortController().signal, () => {}, runtime);
      await gate.entered;
      assert.equal(h.calls.length, 1);
      h.policy.unavailable();
      gate.release();
      assert.deepEqual(await pending, { status: 'not_authorized' });
      assert.equal(h.engine.dispatches, 1);
      assert.equal(h.calls.length, 1);
      const audit = h.audit.drain();
      assert.equal(audit.at(-1)?.decision, 'not_authorized');
      assert.equal(audit.at(-1)?.dispatched, true);
      assert.doesNotMatch(sorted(audit), new RegExp(canary));
      assert.equal(h.broker.active, 0);
      assert.equal(h.audit.reservations, 0);
    } finally {
      gate.release();
      await h.cleanup();
    }
  },
);
