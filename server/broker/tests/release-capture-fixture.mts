// Adapted from the existing release-final offline chain; no AppModule or live stores.
import '../../api/node_modules/reflect-metadata/Reflect.js';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { createServer, request, type Server } from 'node:http';
import { Module } from '../../api/node_modules/@nestjs/common/index.js';
import { NestFactory } from '../../api/node_modules/@nestjs/core/index.js';
import type { NestExpressApplication } from '../../api/node_modules/@nestjs/platform-express/index.js';
import type { AuthStore } from '../../api/src/auth/auth.store.js';
import { RuntimeIdentity } from '../../api/src/runtime/browser-runtime-identity.js';
import { BrowserRuntimeController } from '../../api/src/runtime/browser-runtime.controller.js';
import { RuntimeApiService } from '../../api/src/runtime/runtime-api.service.js';
import { createRuntimeIntake } from '../../api/src/runtime/runtime-intake.js';
import { initializeRuntimeStore, RuntimeStore } from '../../api/src/runtime/runtime-store.js';
import { CallerJournal, initializeCallerJournal } from '../../api/src/runtime/runtime-caller-journal.js';
import type { RuntimeImageLinkAdapter } from '../../api/src/runtime/runtime-image-link.adapter.js';
import { createQualifiedRuntimePort } from '../../api/src/runtime/runtime-live-bootstrap.js';
import { EnrolledRuntimeCaller } from '../src/enrolled-runtime.js';
import { UnixEngine } from '../src/engine.js';
import { verifyPrivateBoundary } from '../src/boundary.js';
import { listenApplicationCaller, UnixApplicationCaller } from '../../runtime/src/application-ipc.js';
import type { Target } from '../../runtime/src/contract.js';
import type {
  DispatchAck,
  LiveIntent,
  Qualification,
  QualifiedCapturePort,
} from '../../runtime/src/live-port.js';

export const origin = 'https://release-capture.invalid'; // Comparison only, never fetched.
export const token = 's'.repeat(43);
export const ipcCredential = 'c'.repeat(64);
export const dispatchKey = 'd'.repeat(64);
export const canary = 'RELEASE_CAPTURE_SYNTHETIC_PRIVATE_CANARY';
export const target: Target = {
  targetId: 'a'.repeat(32),
  containerId: 'b'.repeat(64),
  context: 'release-capture',
  contextVersion: 1,
  version: 1,
  importAllowed: true,
  liveAllowed: true,
};
let sequence = 0;
export async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}
export function rawInspect(running: unknown = true) {
  return {
    Id: target.containerId,
    State: { Running: running, Error: canary },
    Image: `sha256:${'f'.repeat(64)}`,
    Name: canary,
    LogPath: canary,
    Config: { User: '1000', Env: [canary], Labels: { private: canary }, Cmd: [canary], Entrypoint: [canary] },
    HostConfig: {
      Privileged: true,
      ReadonlyRootfs: false,
      UsernsMode: '',
      NetworkMode: 'host',
      SecurityOpt: ['seccomp=unconfined', `apparmor=${canary}`],
      CapAdd: ['SYS_ADMIN'],
      PortBindings: { '443/tcp': [{ HostIp: canary, HostPort: '4242' }] },
    },
    Mounts: [{ Type: 'bind', RW: false, Source: `/${canary}/docker.sock`, Destination: `/${canary}` }],
    NetworkSettings: { IPAddress: canary },
    Unknown: { nested: canary },
  };
}

export async function fixture(options: { qualified?: boolean; imageSemantics?: boolean } = {}) {
  const owner = `release-capture-owner-${sequence++}`;
  const dir = realpathSync(
    mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), 'release-capture-')),
  );
  chmodSync(dir, 0o700);
  const enginePath = join(dir, 'e'),
    ipcPath = join(dir, 'i'),
    apiPath = join(dir, 'a');
  const apiDb = join(dir, 'api.sqlite'),
    journalDb = join(dir, 'caller.sqlite');
  const forbidden = [join(dir, 'auth-never-created.sqlite'), join(dir, 'images-never-created.sqlite')];
  const calls: { method: string; path: string }[] = [];
  const intents: LiveIntent[] = [],
    acks: DispatchAck[] = [],
    journalEvents: string[] = [];
  let raw = rawInspect();
  let expectedBrokerSubject = '';
  let imageCalls = 0;
  let current = true;
  let journal: CallerJournal | undefined, store: RuntimeStore | undefined;
  let app: NestExpressApplication | undefined;
  let ipc: Awaited<ReturnType<typeof listenApplicationCaller>> | undefined;
  let platformMocked = false;
  const descriptor = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const nativePlatform = process.platform;
  const engine = new UnixEngine();
  let beforeResponse: (() => Promise<void>) | undefined;
  const upstream = createServer(async (req, res) => {
    calls.push({ method: req.method!, path: req.url! });
    assert.equal(req.method, 'GET');
    assert.equal(req.url, `/v1.47/containers/${target.containerId}/json`);
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers['x-broker-grant'], undefined);
    assert.equal(req.headers.cookie, undefined);
    assert.equal(journal!.state(intents.at(-1)!), 'dispatched');
    await beforeResponse?.();
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(raw));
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
    const keys = generateKeyPairSync('ed25519'); // Ephemeral synthetic signing only, never persisted.
    const der = keys.publicKey.export({ format: 'der', type: 'spki' });
    const enrollment = {
      subject: owner,
      target,
      signerId: 'e'.repeat(32),
      publicKey: der.toString('base64'),
      fingerprint: createHash('sha256').update(der).digest('hex'),
      sourceVersion: 'operator-runtime-v1' as const,
    };
    store.enroll(enrollment);
    const enrolled = () =>
      new EnrolledRuntimeCaller(
        {
          context: target.context,
          contextVersion: 1,
          tapEndpoint: enginePath,
          imageConfigSemantics: options.imageSemantics ?? true,
        },
        verifyPrivateBoundary(dir, enginePath),
        1,
        () => current,
        journal!,
        engine,
      );
    const allowed = (subject: string, t: Readonly<Target>, brokerSubject: string) =>
      subject === owner &&
      Object.entries(target).every(([key, value]) => t[key as keyof Target] === value) &&
      brokerSubject === expectedBrokerSubject;
    let port: QualifiedCapturePort | undefined;

    if (options.qualified !== false) {
      if (nativePlatform !== 'linux') {
        await assert.rejects(
          listenApplicationCaller(ipcPath, ipcCredential, enrolled(), allowed),
          /QUALIFICATION_MISSING/,
        );
        assert.equal(existsSync(ipcPath), false);
      }

      // TEST-ONLY gate simulation. This does not establish Linux, topology or independent acceptance.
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
      port = createQualifiedRuntimePort({
        qualification,
        independentReview: () => current,
        applicationSocket: ipcPath,
        applicationCredential: ipcCredential,
        dispatchKey,
      });
    }

    const images = {
      resolve: async () => {
        imageCalls++;
        throw new Error('IMAGE_LINK_UNAVAILABLE');
      },
    } as unknown as RuntimeImageLinkAdapter;
    const api = new RuntimeApiService(store, port, images);
    const identity = new RuntimeIdentity({
      userForToken: (value: string) =>
        value === token ? { id: owner } : value === 'x'.repeat(43) ? { id: 'foreign-owner' } : undefined,
    } as unknown as AuthStore);
    class Root {}
    Module({
      controllers: [BrowserRuntimeController],
      providers: [
        { provide: RuntimeIdentity, useValue: identity },
        { provide: RuntimeApiService, useValue: api },
      ],
    })(Root);
    process.env.AUTH_ORIGIN = origin; // Synthetic only; qualification runner uses an empty child env.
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
            path: '/api/v1/browser/runtime' + path,
            method: bytes ? 'POST' : 'GET',
            agent: false,
            headers: {
              Host: 'release-capture.invalid',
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
    const consent = async (mode: 'broker-capture' | 'imported-historical' = 'broker-capture') => {
      const response = await wire('/consents', { targetId: target.targetId, mode, confirmed: true });
      assert.equal(response.status, 201);
      const result = response.body as { consentId: string };
      expectedBrokerSubject = store!.authority(owner, result.consentId, mode).brokerSubject;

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
      owner,
      enginePath,
      ipcPath,
      enrollment,
      keys,
      port,
      store: () => store!,
      journal: () => journal!,
      imageCalls: () => imageCalls,
      raw: (value: typeof raw) => {
        raw = value;
      },
      current: (value: boolean) => {
        current = value;
      },
      holdResponse: (wait: () => Promise<void>) => {
        beforeResponse = wait;
      },
      cleanup,
      assertNoPersistedSecrets: () => {
        for (const path of [apiDb, journalDb].flatMap((p) => [p, `${p}-wal`]).filter(existsSync)) {
          const bytes = readFileSync(path);
          for (const secret of [canary, ipcCredential, dispatchKey, token]) {
            assert.equal(bytes.includes(Buffer.from(secret)), false);
          }
        }
      },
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
