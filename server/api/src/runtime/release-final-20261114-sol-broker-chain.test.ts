import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { createServer, request, type Server } from 'node:http';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AuthStore } from '../auth/auth.store.js';
import { RuntimeIdentity } from './browser-runtime-identity.js';
import { BrowserRuntimeController } from './browser-runtime.controller.js';
import { RuntimeApiService } from './runtime-api.service.js';
import { createRuntimeIntake } from './runtime-intake.js';
import { initializeRuntimeStore, RuntimeStore } from './runtime-store.js';
import { CallerJournal, initializeCallerJournal } from './runtime-caller-journal.js';
import { RuntimeImageLinkAdapter } from './runtime-image-link.adapter.js';
import { createQualifiedRuntimePort } from './runtime-live-bootstrap.js';
import { validateCaptureHash } from './runtime-evidence.js';
import { EnrolledRuntimeCaller } from '../../../broker/src/enrolled-runtime.js';
import { UnixEngine } from '../../../broker/src/engine.js';
import { verifyPrivateBoundary } from '../../../broker/src/boundary.js';
import { listenApplicationCaller, UnixApplicationCaller } from '../../../runtime/src/application-ipc.js';
import { EXCLUSIONS, type Report, type Target } from '../../../runtime/src/contract.js';
import type { DispatchAck, LiveIntent, Qualification } from '../../../runtime/src/live-port.js';
import { offlineUnixOnly } from '../../../broker/tests/release-final-20261114-sol-offline.js';

const prefix = '/api/v1/browser/runtime';
const origin = 'https://release-final.invalid'; // A comparison string only; never fetched.
const owner = 'release-final-owner';
const token = 's'.repeat(43);
const ipcCredential = 'c'.repeat(64);
const dispatchKey = 'd'.repeat(64);
const canary = 'RELEASE_FINAL_CHAIN_SYNTHETIC_PRIVATE_CANARY';
const target: Target = {
  targetId: 'a'.repeat(32),
  containerId: 'b'.repeat(64),
  context: 'release-final',
  contextVersion: 1,
  version: 1,
  importAllowed: true,
  liveAllowed: true,
};
const close = async (server: Server) => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
};

async function fixture() {
  // Short canonical owned paths stay below sockaddr_un bounds on macOS. No user stores.
  const dir = realpathSync(
    mkdtempSync(join(fileURLToPath(new URL('../../../broker/', import.meta.url)), '.rf-')),
  );
  chmodSync(dir, 0o700);
  const enginePath = join(dir, 'e'),
    ipcPath = join(dir, 'i'),
    apiPath = join(dir, 'a');
  const apiDb = join(dir, 'api.sqlite'),
    journalDb = join(dir, 'caller.sqlite');
  const forbidden = [join(dir, 'auth-never-created.sqlite'), join(dir, 'images-never-created.sqlite')];
  const calls: { method: string; path: string }[] = [];
  const intents: LiveIntent[] = [];
  const acks: DispatchAck[] = [];
  const journalEvents: string[] = [];
  let running: unknown = true;
  let expectedBrokerSubject = '';
  let imageCalls = 0;
  let journal: CallerJournal | undefined;
  let store: RuntimeStore | undefined;
  let app: NestExpressApplication | undefined;
  let ipc: Awaited<ReturnType<typeof listenApplicationCaller>> | undefined;
  let platformMocked = false;
  const descriptor = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const nativePlatform = process.platform;
  const engine = new UnixEngine();
  const upstream = createServer((req, res) => {
    calls.push({ method: req.method!, path: req.url! });
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers['x-broker-grant'], undefined);
    assert.equal(journal!.state(intents.at(-1)!), 'dispatched');
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        Id: target.containerId,
        State: { Running: running, Error: canary },
        Image: `sha256:${'f'.repeat(64)}`,
        Config: { User: '1000', Env: [canary], Labels: { private: canary } },
        HostConfig: { Privileged: false, ReadonlyRootfs: true, UsernsMode: '' },
        Mounts: [],
        NetworkSettings: { IPAddress: canary },
      }),
    );
  });
  class ObservedJournal extends CallerJournal {
    override consume(intent: LiveIntent, permit: unknown, now = Date.now()) {
      super.consume(intent, permit, now);
      intents.push(structuredClone(intent));
      journalEvents.push('consumed');
    }
    override dispatched(intent: LiveIntent) {
      super.dispatched(intent);
      journalEvents.push('dispatched');
    }
    override settle(intent: LiveIntent, uncertain: boolean) {
      super.settle(intent, uncertain);
      journalEvents.push(uncertain ? 'indeterminate' : 'settled');
    }
  }
  const cleanup = async () => {
    try {
      if (app) {
        app.getHttpServer().closeAllConnections();
        await app.close();
      }

      if (ipc) {
        ipc.server.closeAllConnections();
        await ipc.close();
      }

      if (upstream.listening) {
        await close(upstream);
      }

      journal?.close();
      store?.close();
    } finally {
      if (platformMocked) {
        Object.defineProperty(process, 'platform', descriptor);
      }

      delete process.env.AUTH_ORIGIN;
      rmSync(dir, { recursive: true, force: true });
    }
  };
  try {
    await new Promise<void>((resolve, reject) => {
      upstream.once('error', reject);
      upstream.listen(enginePath, resolve);
    });
    chmodSync(enginePath, 0o600);
    initializeRuntimeStore(apiDb, [journalDb, ...forbidden]);
    initializeCallerJournal(journalDb, [apiDb, ...forbidden]);
    store = new RuntimeStore(apiDb, Date.now, [journalDb, ...forbidden]);
    journal = new ObservedJournal(journalDb, dispatchKey, [apiDb, ...forbidden]);
    const { publicKey } = generateKeyPairSync('ed25519');
    const der = publicKey.export({ format: 'der', type: 'spki' });
    store.enroll({
      subject: owner,
      target,
      signerId: 'e'.repeat(32),
      publicKey: der.toString('base64'),
      fingerprint: createHash('sha256').update(der).digest('hex'),
      sourceVersion: 'operator-runtime-v1',
    });
    const enrolled = () =>
      new EnrolledRuntimeCaller(
        {
          context: target.context,
          contextVersion: target.contextVersion,
          tapEndpoint: enginePath,
          imageConfigSemantics: true,
        },
        verifyPrivateBoundary(dir, enginePath),
        1,
        () => true,
        journal!,
        engine,
      );
    const allowed = (subject: string, t: Readonly<Target>, brokerSubject: string) =>
      subject === owner &&
      Object.entries(target).every(([key, value]) => t[key as keyof Target] === value) &&
      brokerSubject === expectedBrokerSubject;

    if (nativePlatform !== 'linux') {
      await assert.rejects(
        listenApplicationCaller(ipcPath, ipcCredential, enrolled(), allowed),
        /QUALIFICATION_MISSING/,
      );
      assert.equal(existsSync(ipcPath), false);
    }

    // Deliberate TEST-ONLY gate simulation. Neither this property nor permissive reviews attest Linux.
    Object.defineProperty(process, 'platform', { ...descriptor, value: 'linux' });
    platformMocked = true;
    const caller = enrolled();
    ipc = await listenApplicationCaller(
      ipcPath,
      ipcCredential,
      {
        inspect: (intent, signal, ack, permit) =>
          caller.inspect(
            intent,
            signal,
            (decision) => {
              acks.push(decision);
              ack(decision);
            },
            permit,
          ),
        invalidate: (fence) => caller.invalidate(fence),
      },
      allowed,
    );
    const qualification: Qualification = {
      schema: 'runtime-qualification-v1',
      fixtureAccepted: true,
      applicationAccepted: true,
      protocolAccepted: true,
      platform: 'linux',
      context: target.context,
      contextVersion: 1,
      sourceHash: '1'.repeat(64),
      topologyHash: '2'.repeat(64),
      epoch: 1,
      expiresAt: Date.now() + 240000,
    };
    const port = createQualifiedRuntimePort({
      qualification,
      independentReview: () => true,
      applicationSocket: ipcPath,
      applicationCredential: ipcCredential,
      dispatchKey,
    });
    const images = {
      resolve: async () => {
        imageCalls++;
        throw new Error('IMAGE_LINK_UNAVAILABLE');
      },
    } as unknown as RuntimeImageLinkAdapter;
    const api = new RuntimeApiService(store, port, images);
    // Exercise real cookie/Origin policy with a synthetic lookup, not a real AuthStore/account.
    const identity = new RuntimeIdentity({
      userForToken: (value: string) =>
        value === token ? { id: owner } : value === 'x'.repeat(43) ? { id: 'foreign-owner' } : undefined,
    } as unknown as AuthStore);

    // Keep this narrowly composed: importing AppModule would load unrelated runtime/provider stores.
    class Root {}
    Module({
      controllers: [BrowserRuntimeController],
      providers: [
        { provide: RuntimeIdentity, useValue: identity },
        { provide: RuntimeApiService, useValue: api },
      ],
    })(Root);
    process.env.AUTH_ORIGIN = origin; // Synthetic, in an env -i child. No ambient env is read/saved.
    app = await NestFactory.create<NestExpressApplication>(Root, {
      logger: false,
      bodyParser: false,
      abortOnError: false,
    });
    app.use(createRuntimeIntake((req) => identity.resolve(req, true)));
    api.configureRawIntake();
    await app.listen(apiPath);
    chmodSync(apiPath, 0o600);
    const wire = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
      new Promise<{ status: number; body: unknown; text: string }>((resolve, reject) => {
        const bytes = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
        const req = request(
          {
            socketPath: apiPath,
            path: prefix + path,
            method: bytes ? 'POST' : 'GET',
            agent: false,
            headers: {
              Host: 'release-final.invalid',
              Cookie: `demo_session=${token}`,
              ...(bytes
                ? {
                    Origin: origin,
                    'Content-Type': 'application/json',
                    'Content-Length': String(bytes.length),
                  }
                : {}),
              ...headers,
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            res.on('error', reject);
            res.on('end', () => {
              try {
                const text = Buffer.concat(chunks).toString();
                assert.equal(res.headers['cache-control'], 'no-store');
                assert.doesNotMatch(text, new RegExp(canary));
                assert.doesNotMatch(text, /brokerSubject|publicKey|privateKey|tapEndpoint|dispatchKey/);
                resolve({ status: res.statusCode!, body: JSON.parse(text), text });
              } catch (error) {
                reject(error);
              }
            });
          },
        );
        req.setTimeout(7000, () => req.destroy(new Error('test_wire_deadline')));
        req.on('error', reject);
        req.end(bytes);
      });
    const consent = async () => {
      const response = await wire('/consents', {
        targetId: target.targetId,
        mode: 'broker-capture',
        confirmed: true,
      });
      assert.equal(response.status, 201);
      const result = response.body as { consentId: string };
      expectedBrokerSubject = store!.authority(owner, result.consentId, 'broker-capture').brokerSubject;

      return result.consentId;
    };

    return {
      dir,
      apiDb,
      journalDb,
      forbidden,
      api,
      wire,
      consent,
      engine,
      calls,
      intents,
      acks,
      journalEvents,
      store: () => store!,
      journal: () => journal!,
      imageCalls: () => imageCalls,
      running: (value: unknown) => {
        running = value;
      },
      cleanup,
      reopenReport: async (id: string) => {
        app!.getHttpServer().closeAllConnections();
        await app!.close();
        app = undefined;
        store!.close();
        store = undefined;
        store = new RuntimeStore(apiDb, Date.now, [journalDb, ...forbidden]);

        return store.read(owner, id);
      },
      restartCaller: async () => {
        ipc!.server.closeAllConnections();
        await ipc!.close();
        ipc = undefined;
        journal!.close();
        journal = undefined;
        journal = new ObservedJournal(journalDb, dispatchKey, [apiDb, ...forbidden]);
        ipc = await listenApplicationCaller(ipcPath, ipcCredential, enrolled(), allowed);

        return new UnixApplicationCaller(ipcPath, ipcCredential, dispatchKey);
      },
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

test(
  'release-final MOCK-qualified Nest Unix HTTP -> IPC -> durable journal -> broker -> fake API1.47 -> publication/replay/restart',
  { timeout: 20000 },
  async (t) => {
    offlineUnixOnly(t);
    const nativePlatform = process.platform;
    const f = await fixture();
    try {
      const deniedHeaders: Record<string, string>[] = [
        { Cookie: '' },
        { Origin: 'https://wrong.invalid' },
        { Authorization: 'Bearer forbidden' },
      ];
      for (const headers of deniedHeaders) {
        const denied = await f.wire(
          '/consents',
          { targetId: target.targetId, mode: 'broker-capture', confirmed: true },
          headers,
        );
        assert.ok([400, 401, 403].includes(denied.status));
        assert.equal(f.engine.dispatches, 0);
        assert.equal(f.intents.length, 0);
      }
      const consentId = await f.consent();
      const body = { idempotencyKey: '3'.repeat(32), consentId, targetId: target.targetId };
      assert.equal((await f.wire('/captures', { ...body, path: '/containers/create' })).status, 400);
      assert.equal(
        (await f.wire('/captures', body, { Cookie: `demo_session=${'x'.repeat(43)}` })).status,
        403,
      );
      assert.equal(f.calls.length, 0);
      const created = await f.wire('/captures', body);
      assert.equal(created.status, 202);
      const receipt = created.body as { captureId: string; created: boolean };
      assert.equal(receipt.created, true);
      await f.api.settled();
      assert.equal(f.engine.dispatches, 1);
      assert.deepEqual(f.calls, [{ method: 'GET', path: `/v1.47/containers/${target.containerId}/json` }]);
      assert.deepEqual(f.acks, ['dispatched']);
      assert.deepEqual(f.journalEvents, ['consumed', 'dispatched', 'settled']);
      assert.equal(f.journal().state(f.intents[0]), 'settled');
      const detail = await f.wire(`/captures/${receipt.captureId}`);
      assert.equal(detail.status, 200);
      const report = detail.body as Report;
      assert.equal(report.state, 'completed');
      assert.equal(report.mode, 'broker-capture');
      assert.ok(report.evidence);
      validateCaptureHash(report.evidence);
      assert.equal(report.evidence.snapshot.containerId, target.containerId);
      assert.deepEqual(report.evidence.snapshot.context, { id: target.context, version: 1 });
      assert.deepEqual(report.evidence.binding, {
        nonce: f.intents[0].nonce,
        consentId,
        authorityEpoch: f.intents[0].epoch,
      });
      assert.deepEqual(report.exclusions, EXCLUSIONS);
      assert.equal(report.links.length, 0); // Config digest is NOT verified manifest/platform/CVE linkage.
      assert.equal(f.imageCalls(), 0);
      assert.equal(
        (
          await f.wire(`/captures/${receipt.captureId}`, undefined, {
            Cookie: `demo_session=${'x'.repeat(43)}`,
          })
        ).status,
        404,
      );
      const saved = detail.text;
      f.running(false);
      const replay = await f.wire('/captures', body);
      assert.deepEqual(replay.body, { captureId: receipt.captureId, created: false });
      assert.equal((await f.wire(`/captures/${receipt.captureId}`)).text, saved);
      assert.equal(f.calls.length, 1);
      // Separate caller process restart is simulated by new objects and the actual reopened journal/IPC.
      const restarted = await f.restartCaller();
      assert.equal(f.journal().state(f.intents[0]), 'settled');
      const replayAcks: DispatchAck[] = [];
      await assert.rejects(
        restarted.inspect(f.intents[0], new AbortController().signal, (ack) => replayAcks.push(ack)),
        /NOT_AUTHORIZED/,
      );
      assert.deepEqual(replayAcks, ['aborted']);
      assert.equal(f.calls.length, 1);
      assert.equal(f.engine.dispatches, 1);
      assert.deepEqual(await f.reopenReport(receipt.captureId), report);
      assert.equal(f.calls.length, 1);
      assert.ok(f.forbidden.every((path) => !existsSync(path)));
    } finally {
      await f.cleanup();
      assert.equal(process.platform, nativePlatform);
      assert.equal(existsSync(f.dir), false);
    }
  },
);

test(
  'release-final MOCK-qualified chain: stopped and malformed same-response state yield typed failures, no evidence, one GET each',
  { timeout: 20000 },
  async (t) => {
    offlineUnixOnly(t);
    const f = await fixture();
    try {
      for (const [index, state, reason] of [
        [0, false, 'TARGET_NOT_RUNNING'],
        [1, 'true', 'INVALID_RUNTIME_INPUT'],
      ] as const) {
        f.running(state);
        const consentId = await f.consent();
        const response = await f.wire('/captures', {
          idempotencyKey: String(index + 4).repeat(32),
          consentId,
          targetId: target.targetId,
        });
        assert.equal(response.status, 202);
        await f.api.settled();
        const report = (await f.wire(`/captures/${(response.body as { captureId: string }).captureId}`))
          .body as Report;
        assert.equal(report.state, 'failed');
        assert.equal(report.reason, reason);
        assert.equal(report.evidence, null);
        assert.equal(f.journal().state(f.intents[index]), 'settled');
        assert.equal(f.engine.dispatches, index + 1);
        assert.equal(f.calls.length, index + 1);
      }
      assert.deepEqual(f.acks, ['dispatched', 'dispatched']);
      assert.equal(f.imageCalls(), 0);
    } finally {
      await f.cleanup();
    }
  },
);
