#!/usr/bin/env node
// Single incident, restore existing v6 only. No builds, publication, migration or unlock.
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { isDeepStrictEqual as equal } from 'node:util';
import {
  PROJECT,
  STATE,
  runIsolatedDocker,
  validateExportManifest,
  helperAuthorityProjection,
} from './public-image-stand.mjs';
import { dockerEnvironment } from './local-stand.mjs';
import { directory, writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import { privateFile, byteFile, directoryIdentity } from './public-llm-build-continuation.mjs';
import {
  captureOpenAiPreflightState,
  expectedPublicLlmConfig,
  publicLlmEnvironmentOverlay,
  validatePublicLlmImage,
  validatePublicLlmContainer,
  inspectCurrentPublicLlmNamespace,
  currentPublicLlmHelperArguments,
  validateCurrentPublicLlmHelper,
  PUBLIC_LLM_EXPORT_PROGRAM,
  publicAuthSchema,
  sealedSnapshotDatabase,
} from './public-llm-stand.mjs';
import { assertNoOpenAiDockerSecret, PUBLIC_IMAGE_OPERATIONS } from './public-llm-source-build.mjs';
import { captureDeploymentCatalog } from './public-llm-deployment-catalog.mjs';
import { readCurrentBackupExport, transferCurrentBackupSnapshot } from './public-current-backup-transfer.mjs';
import {
  captureOpenAiRestoreSource,
  readOpenAiRestoreBaseline,
  decodeOpenAiRestoreBatch,
  collectOpenAiRestoreMetadata,
  openAiRestoreReadyProgram,
  classifyOpenAiRestoreReadiness,
} from './public-openai-prebuild-restore.mjs';

export const INCIDENT = Object.freeze({
  audit: 'deploy-41522be2994d3a54fd5cd010ac26d3d4',
  attempt: 'restore-existing-v6',
  reviewer: 'user-qualified-restore-only-41522be',
  stand: '8f9947ef7c5b159d51a25cff98c6d702bcd8c0b7c4e060bd496a54086c51b1c0',
  source: 'db7d819d3c32104babc12a839e4613b545d46e2fbe8004112dba6df5c340e8f2',
  daemon: 'e885af45-d5ea-4456-ad7e-9d1dfa757bf2',
});
export const OLD = Object.freeze({
  web: [
    'ac64c9465a77488de420830e151b7d2abfaded2e93d79e0949e3bae020649cf2',
    'sha256:9b58523dc2607bf57e1dfc9483f2a857ee19cbe647e9423a0a7030ace8b0dd6e',
  ],
  api: [
    '7014602e04f96c56fd72acfc80c165509fce60cd434c0dc22ec2b6737e150fc4',
    'sha256:d295e5a911036b14506be032d263f6d04fe24c77c5b0d9daf1032501779affe6',
  ],
  worker: [
    'b3b64f19ff495e125ba67a42428b1d727c4803955c2136114f396f443ac79665',
    'sha256:f5c491a3fdc1010c50ac88972cf8de94bd990a268ffcd55c9aa38b41bfa907f9',
  ],
  egress: [
    '6f0c9cf6259938d35e13bfb78ad515f424d4ce3e7420a92c0e0d7b8cfa25ac55',
    'sha256:ce9ff52cb3aa1c5f6011bec9c239c6446a1c385f30256a9cc85fc00f436c889f',
  ],
  'llm-egress': [
    'b4ef3b7a86349686de8425d91e9fbc64afa2ce1e16ae7f7bfc0ad48d0450500a',
    'sha256:bc498e780d996ab556d6729ccbf67884699d1435af3d0b46ca657502c2725ced',
  ],
  'openai-egress': [
    'ce7d395d3be04ce216e3807478e8b60c2d7a427d3b230af54bcba30a6c3becd9',
    'sha256:b9aa986bd938ff3b60eb48ad98f1b0dd58823a0e20bb2aa50164b459f2f99938',
  ],
  'auth-volume-init': [
    '02b6997516ad2ecfc4b0b768ae9ba591796833937af6697cf83c05f6cec0ab8b',
    'sha256:bdf57e528e45e4433820e045b29b4597825a1c9e38353532d90a01445013f82e',
  ],
  'scan-volume-init': [
    '225e57a62f24ebdb6166684a3293e3c41a0eb3092cf30fa952271bf6d82203c2',
    'sha256:bdf57e528e45e4433820e045b29b4597825a1c9e38353532d90a01445013f82e',
  ],
});
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))),
  SELF = 'scripts/public-images-v6-restore-41522be.mjs';
const requireApi = createRequire(new URL('../server/api/package.json', import.meta.url));
const roles = Object.keys(OLD).sort(),
  phases = ['fenced', 'before-api', 'after-api'];
const need = (v) => {
  if (!v) {
    throw Error('INCIDENT_RESTORE_GUARD');
  }
};
const exists = (p) => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;
const names = (p) => fs.readdirSync(p).sort();
const canonical = (v) =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v;
const hash = (v) =>
  crypto
    .createHash('sha256')
    .update(typeof v === 'string' ? v : JSON.stringify(canonical(v)))
    .digest('hex');
const hex = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const parse = (s) => JSON.parse(s);
const role = (c) => c.Config.Labels['com.docker.compose.service'];
const epoch = (c) => [
  c.Id,
  c.State.StartedAt,
  c.State.FinishedAt,
  c.State.Pid,
  c.RestartCount,
  c.State.Running,
  c.State.Status,
  c.State.ExitCode,
  c.State.Error,
];
const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
function control(c) {
  const command = [...(c.Config.Entrypoint ?? []), ...c.Config.Cmd];
  need(c.Path === command[0] && equal(c.Args, command.slice(1)));
  assertNoOpenAiDockerSecret(c.Config);
  const config = structuredClone(c.Config);
  config.Env = config.Env.filter((v) => !v.startsWith('SCAN_JWT_SECRET='));

  return hash({
    Name: c.Name,
    Image: c.Image,
    Path: c.Path,
    Args: c.Args,
    Config: config,
    HostConfig: c.HostConfig,
    Mounts: [...c.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)),
  });
}

export function validateIncidentState(c, running) {
  need(
    c.RestartCount === 0 &&
      !c.State.OOMKilled &&
      !c.State.Paused &&
      !c.State.Restarting &&
      !c.State.Dead &&
      !c.State.Error,
  );
  need(c.State.Running === running && c.State.Status === (running ? 'running' : 'exited'));

  if (running) {
    need(Number.isSafeInteger(c.State.Pid) && c.State.Pid > 0 && c.State.ExitCode === 0);
  } else {
    need(c.State.Pid === 0);
    const forced =
      c.Id === OLD.egress[0] &&
      c.Image === OLD.egress[1] &&
      c.State.StartedAt === '2026-11-02T13:37:59.202516305Z' &&
      c.State.FinishedAt === '2026-11-02T14:57:14.251304922Z';
    need(c.State.ExitCode === 0 || (forced && c.State.ExitCode === 137));
  }

  need(Number.isFinite(Date.parse(c.State.StartedAt)) && c.State.StartedAt !== '0001-01-01T00:00:00Z');
}
const sameStores = (a, b) =>
  a?.historyVersion === 4 &&
  b?.historyVersion === 4 &&
  a.llm !== null &&
  b.llm !== null &&
  equal(a.core, b.core) &&
  equal(a.llm, b.llm);
export async function executeIncidentRestore(ops) {
  await ops.verify();
  await ops.intent();
  const b0 = await ops.snapshot('fenced');
  need(b0.historyVersion === 4 && b0.llm !== null);
  await ops.start('egress');
  await ops.start('worker');
  await ops.ready('worker');
  need(sameStores(b0, await ops.snapshot('before-api')));
  await ops.start('api');
  await ops.ready('api');
  need(sameStores(b0, await ops.snapshot('after-api')));
  await ops.start('web');
  await ops.ready('web');
  await ops.verify();
  await ops.finish();

  return {
    outcome: 'restored-old-v6-maintenance-hold',
    preserved: true,
    migration: false,
    lockRetained: true,
  };
}

export async function prepareIncidentRestore({
  root = ROOT,
  run = runIsolatedDocker,
  ambient = process.env,
  now = () => performance.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  request = fetch,
} = {}) {
  let phase = 'admission',
    claimed = false;
  const records = [],
    snapshots = [],
    snapshotDirectories = [];
  const reportError = (error) => {
    const e = Error('RESTORE_41522BE_REFUSED_OR_HOLD');
    e.phase = phase;
    e.claimed = claimed;

    return e;
  };
  try {
    need(resolve(root) === root && fs.realpathSync(root) === root);
    const statePath = join(root, STATE),
      audit = join(statePath, 'llm-deployments', INCIDENT.audit),
      lock = join(statePath, '.operation.lock'),
      stage = join(lock, 'llm-candidate'),
      attempt = join(audit, INCIDENT.attempt);
    need(!exists(attempt));
    phase = 'source';
    const source = captureOpenAiRestoreSource(root),
      self = byteFile(join(root, SELF), false, { maxBytes: 1024 ** 2 });
    need(
      source.digest === INCIDENT.source &&
        byteFile(join(root, 'scripts/public-llm-stand.mjs'), false).sha256 === INCIDENT.stand,
    );
    // Bind this NEW stopped incident to the completed, independently archived
    // terminalization. Its token is evidence only, never execution authority here.
    const previousRoot = join(
      statePath,
      'exact-recovery-compensations/images-v6-03abeabcdf0638d83003f05c71011d65',
    );
    const previousAuthority = privateFile(
        join(previousRoot, 'incident/terminalize-restored-v6/authority.json'),
        4 * 1024 ** 2,
      ),
      previousReceipt = privateFile(join(previousRoot, 'terminalized-v6.json'), 65536);
    const saved = parse(previousAuthority.bytes),
      terminal = parse(previousReceipt.bytes);
    need(
      hash(saved) === '57b90e92aa01568462308a8c56281bdc9682285c237ccadbfd697f96d6ffb04b' &&
        terminal.review === hash(saved),
    );
    need(
      terminal.audit === 'deploy-03abeabcdf0638d83003f05c71011d65' &&
        terminal.outcome === 'restored-old-v6-terminalized' &&
        terminal.preserved === true &&
        terminal.freshStoresEqual === true &&
        terminal.historicalEqualityClaimed === false &&
        terminal.authSchema === 'A2' &&
        terminal.migration === false &&
        terminal.appLifecycle === false &&
        terminal.publishedProfileUnchanged === true,
    );
    need(
      terminal.source === 'b9c13bd13c04a240bb545ecf13d2b3037ca4e45df65505ed8930d49dea12fcdb' &&
        terminal.entry === '8044267dd625bb8855c0df702f42bd8d3e1e19dfc3369a06bc9fea66538e6057',
    );
    phase = 'published-state';
    const captured = captureOpenAiPreflightState(root),
      selection = captured.priorSelection,
      profile = captured.profile;
    need(
      selection.version === 6 &&
        !Object.hasOwn(selection, 'operations') &&
        profile.version === 2 &&
        profile.cve,
    );
    need(
      equal(selection, saved.selection) &&
        equal(profile, saved.profile) &&
        equal(stamp(fs.lstatSync(join(statePath, 'scan-jwt'))), saved.jwtIdentity),
    );
    const dirs = [statePath, dirname(audit), audit, lock, stage].map(directoryIdentity);
    phase = 'incident-marker';
    const markerFile = privateFile(join(lock, 'mutation.json')),
      marker = parse(markerFile.bytes);
    need(
      equal(marker, {
        version: 1,
        project: PROJECT,
        command: 'public-openai-worker-egress-upgrade',
        phase: 'fence-web',
        endpoint: marker.endpoint,
        authMigration: 'auth-a2-to-a3',
        authMigrationAck: '--ack-auth-a2-to-a3',
      }),
    );
    need(/^unix:\/\/\/[^\s\0]+$/.test(marker.endpoint));
    const stopSubmission = privateFile(join(lock, 'legacy-stop-egress-submission.json'), 4096);
    need(
      equal(parse(stopSubmission.bytes), {
        version: 1,
        id: OLD.egress[0],
        image: OLD.egress[1],
        submittedMs: 1793631404168,
        acknowledgement: '--ack-exact-stateless-gateway-stop-03abeabc',
      }),
    );
    phase = 'incident-schema';
    const schema = privateFile(join(audit, 'history-schema-preflight.json'));
    need(equal(parse(schema.bytes), { version: 1, historyVersion: 4, migrateSummary: false }));
    phase = 'incident-stage';
    const stageFiles = names(stage).map((n) => privateFile(join(stage, n), 16384));
    need(
      equal(
        stageFiles.map((f) => f.path.split('/').at(-1)),
        ['compose.cve.json', 'compose.llm-env.json'],
      ),
    );
    need(stageFiles[0].bytes === privateFile(join(statePath, 'compose.cve.json'), 16384).bytes);
    need(
      equal(
        parse(stageFiles[1].bytes),
        publicLlmEnvironmentOverlay({ ...selection, operations: PUBLIC_IMAGE_OPERATIONS }),
      ),
    );
    phase = 'published-images';
    const pinsFile = privateFile(join(statePath, 'compose.images.json'), 16384),
      pins = parse(pinsFile.bytes);
    need(equal(Object.keys(pins), ['services']) && equal(Object.keys(pins.services).sort(), roles));
    for (const n of roles) {
      need(equal(pins.services[n], { image: OLD[n][1] }));
    }
    phase = 'catalog';
    const catalog = captureDeploymentCatalog(root),
      completed = catalog.entries
        .filter((e) => e.name !== INCIDENT.audit)
        .map((e) => privateFile(join(e.path, 'complete.json'), 4096));
    for (const p of completed) {
      need(equal(parse(p.bytes), { version: 1, project: PROJECT, preserved: true }));
    }
    need(catalog.active.includes(INCIDENT.audit));
    phase = 'release-metadata';
    const cvePaths = [
      profile.cve.releaseHostDir,
      join(profile.cve.releaseHostDir, 'db'),
      profile.cve.publicKeyPath,
      ...['descriptor.json', 'descriptor.sig', 'bundle.bin', 'db/metadata.json', 'db/trivy.db'].map((n) =>
        join(profile.cve.releaseHostDir, n),
      ),
    ];
    const cve = cvePaths.map((p) => {
      need(p.startsWith(statePath + '/') && fs.realpathSync(p) === p);

      return { path: p, identity: stamp(fs.lstatSync(p)) };
    });
    const originals = [
      markerFile,
      stopSubmission,
      schema,
      pinsFile,
      ...stageFiles,
      ...completed,
      previousAuthority,
      previousReceipt,
    ];
    let attemptIdentity;
    const fence = () => {
      source.verify();
      self.verify();
      captured.verify();
      dirs.forEach((f) => f());
      catalog.verify();
      need(
        equal(names(lock), ['legacy-stop-egress-submission.json', 'llm-candidate', 'mutation.json']) &&
          equal(names(stage), ['compose.cve.json', 'compose.llm-env.json']),
      );
      need(
        equal(names(audit), ['history-schema-preflight.json', ...(claimed ? [INCIDENT.attempt] : [])].sort()),
      );
      need(!names(statePath).some((n) => n.endsWith('.lock') && n !== '.operation.lock'));

      if (claimed) {
        attemptIdentity();
        need(
          equal(
            names(attempt),
            [...records.map((p) => p.path.split('/').at(-1)), ...snapshotDirectories].sort(),
          ),
        );
      }

      for (const p of [...originals, ...records]) {
        p.verify();
      }
      for (const s of snapshots) {
        s.verify();
      }
      for (const p of cve) {
        need(fs.realpathSync(p.path) === p.path && equal(stamp(fs.lstatSync(p.path)), p.identity));
      }
    };
    phase = 'protected-fences';
    fence();
    const disk = fs.statfsSync(statePath);
    need(disk.bavail * disk.bsize >= 4 * 1024 ** 3);
    const env = dockerEnvironment(ambient);
    delete env.DOCKER_CONTEXT;
    delete env.DOCKER_TLS_VERIFY;
    delete env.DOCKER_CERT_PATH;
    env.DOCKER_HOST = marker.endpoint;
    env.COMPOSE_DISABLE_ENV_FILE = '1';
    const options = { root, env },
      deadline = now() + 1800000;
    const dispatch = async (args, extra = {}) => {
      fence();
      need(now() < deadline);
      const result = await run(args, {
        ...options,
        ...extra,
        timeout: Math.max(1, Math.floor(Math.min(extra.timeout ?? 30000, deadline - now()))),
      });
      fence();

      return result;
    };
    const model = expectedPublicLlmConfig(root, profile.cve, selection);
    const volumeNames = [
      PROJECT + '_auth_accounts',
      PROJECT + '_scan_ledger',
      selection.keyVolume,
      selection.credentialVolume,
    ];
    need(new Set(volumeNames).size === 4 && volumeNames.every((v) => typeof v === 'string'));
    const networkNames = Object.keys(model.networks).map((n) => model.networks[n].name ?? PROJECT + '_' + n);
    const metadata = async (args) => {
      const [kind, op, ...refs] = args;
      need(['container', 'image', 'volume', 'network'].includes(kind) && ['inspect', 'ls'].includes(op));

      if (op === 'inspect') {
        need(refs.length > 0 && refs.length <= 16 && new Set(refs).size === refs.length);
        for (const ref of refs) {
          need(
            kind === 'container'
              ? hex(ref) || roles.some((n) => ref === PROJECT + '-' + n + '-1')
              : kind === 'image'
                ? /^sha256:[a-f0-9]{64}$/.test(ref) || ref.startsWith(PROJECT + '-')
                : kind === 'volume'
                  ? volumeNames.includes(ref)
                  : networkNames.includes(ref),
          );
        }

        return dispatch(args);
      }

      if (kind === 'image') {
        return dispatch([...args, '--filter', 'reference=' + PROJECT + '-*']);
      }

      if (args.includes('--filter')) {
        need(
          args
            .filter((_, i) => args[i - 1] === '--filter')
            .every((f) => volumeNames.some((v) => f === 'volume=' + v)),
        );

        return dispatch(args);
      }

      const a = await dispatch([
        ...args,
        '--filter',
        'name=' + (kind === 'container' ? '^/' : '^') + PROJECT + (kind === 'container' ? '-' : '_'),
      ]);
      const b = await dispatch([...args, '--filter', 'label=com.docker.compose.project=' + PROJECT]);

      return [...new Set((a + '\n' + b).split('\n').filter(Boolean))].join('\n');
    };
    const one = async (kind, ref) => {
      const a = parse(await metadata([kind, 'inspect', ref]));
      need(a.length === 1);

      return a[0];
    };
    phase = 'daemon';
    need(parse(await dispatch(['info', '--format', '{{json .ID}}'])) === INCIDENT.daemon);
    phase = 'egress-events';
    const events = (
      await dispatch(
        [
          'events',
          '--since',
          '2026-11-02T14:56:43Z',
          '--until',
          '2026-11-02T14:57:16Z',
          '--filter',
          'type=container',
          '--filter',
          'container=' + OLD.egress[0],
          '--filter',
          'event=kill',
          '--filter',
          'event=die',
          '--format',
          '{"action":{{json .Action}},"signal":{{json .Actor.Attributes.signal}},"exit":{{json .Actor.Attributes.exitCode}},"time":{{json .Time}}}',
        ],
        { timeout: 15000 },
      )
    )
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(parse);
    need(
      equal(events, [
        { action: 'kill', signal: '15', exit: null, time: 1793631404 },
        { action: 'kill', signal: '9', exit: null, time: 1793631434 },
        { action: 'die', signal: null, exit: '137', time: 1793631434 },
      ]),
    );
    phase = 'immutable-images';
    const images = {};
    for (const n of roles) {
      const im = await one('image', OLD[n][1]);
      need(im.Id === OLD[n][1]);
      validatePublicLlmImage(im, n);
      images[n] = im;
    }
    phase = 'namespace';
    const inventory = await inspectCurrentPublicLlmNamespace(
      metadata,
      options,
      root,
      profile.cve,
      selection,
      { secret: captured.jwt, images },
    );
    need(
      inventory.containers.length === 8 && inventory.networks.length === 8 && inventory.volumes.length === 4,
    );
    phase = 'peer-control';
    const peers = new Map(inventory.containers.map((c) => [role(c), c]));
    need(equal([...peers.keys()].sort(), roles));
    const stoppedFinished = {
      web: '2026-11-02T14:56:38.808980336Z',
      api: '2026-11-02T14:56:40.130915086Z',
      worker: '2026-11-02T14:56:43.070409629Z',
      egress: '2026-11-02T14:57:14.251304922Z',
    };
    for (const [n, c] of peers) {
      const previous = saved.peers.find((p) => p.name === n);
      need(
        previous &&
          c.Id === OLD[n][0] &&
          c.Image === OLD[n][1] &&
          previous.id === c.Id &&
          previous.image === c.Image &&
          control(c) === previous.control,
      );
      need(c.State.StartedAt === previous.epoch[1] && c.RestartCount === previous.epoch[4]);

      if (stoppedFinished[n]) {
        need(c.State.FinishedAt === stoppedFinished[n]);
      } else {
        need(equal(epoch(c), previous.epoch));
      }

      validateIncidentState(c, ['llm-egress', 'openai-egress'].includes(n));
    }
    need(
      equal(inventory.volumes, saved.volumes) &&
        equal(
          inventory.networks.map((n) => ({ ...n, Containers: {} })),
          saved.networks.map((n) => ({ ...n, Containers: {} })),
        ),
    );
    let activeHelper = null;
    const batch = async (kind, refs) => {
      const unique = [...new Set(refs)];

      return decodeOpenAiRestoreBatch(kind, unique, await metadata([kind, 'inspect', ...unique]));
    };
    const verify = async () => {
      fence();
      const userRequests = volumeNames.flatMap((volume) => [true, false].map((all) => ({ volume, all })));
      const [daemon, containers, ims, vols, nets, ...lists] = await collectOpenAiRestoreMetadata([
        () => dispatch(['info', '--format', '{{json .ID}}']),
        () =>
          batch(
            'container',
            [...peers.values()].map((c) => c.Id).concat(activeHelper ? [activeHelper.id] : []),
          ),
        () =>
          batch(
            'image',
            roles.map((n) => images[n].Id),
          ),
        () => batch('volume', volumeNames),
        () =>
          batch(
            'network',
            inventory.networks.map((n) => n.Name),
          ),
        () => metadata(['network', 'ls', '--format', '{{.Name}}\t{{.Label "com.docker.compose.project"}}']),
        () => metadata(['volume', 'ls', '--format', '{{.Name}}\t{{.Label "com.docker.compose.project"}}']),
        () =>
          metadata([
            'container',
            'ls',
            '--all',
            '--no-trunc',
            '--format',
            '{{.ID}}\t{{.Names}}\t{{.Label "com.docker.compose.project"}}',
          ]),
        ...userRequests.map(
          ({ volume, all }) =>
            () =>
              metadata([
                'container',
                'ls',
                ...(all ? ['--all'] : []),
                '--no-trunc',
                '--filter',
                'volume=' + volume,
                '--format',
                '{{.ID}}',
              ]),
        ),
      ]);
      need(parse(daemon) === INCIDENT.daemon);
      for (const [n, previous] of peers) {
        const c = containers.get(previous.Id);
        need(c.Id === previous.Id && control(c) === control(previous) && equal(epoch(c), epoch(previous)));
        validateIncidentState(c, previous.State.Running);
        validatePublicLlmContainer(
          c,
          n,
          model.services[n],
          images[n],
          model,
          { secret: captured.jwt, images },
          selection,
        );

        if (n === 'api' && previous.State.Running && previous.State.Health?.Status === 'healthy') {
          need(c.State.Health?.Status === 'healthy');
        }
      }
      for (const n of roles) {
        const im = ims.get(images[n].Id);
        need(im.Id === images[n].Id && im.Os === images[n].Os && equal(im.Config, images[n].Config));
        validatePublicLlmImage(im, n);
      }
      for (const v of inventory.volumes) {
        need(equal(vols.get(v.Name), v));
      }
      const lines = (s) => s.trim().split('\n').filter(Boolean).sort();
      need(equal(lines(lists[0]), inventory.networks.map((n) => n.Name + '\t' + PROJECT).sort()));
      need(
        equal(
          lines(lists[1]),
          inventory.volumes
            .filter((v) => v.Name.startsWith(PROJECT + '_'))
            .map((v) => v.Name + '\t' + PROJECT)
            .sort(),
        ),
      );
      for (const n of inventory.networks) {
        const current = nets.get(n.Name);
        need(equal({ ...current, Containers: {} }, { ...n, Containers: {} }));
        need(
          equal(
            Object.keys(current.Containers ?? {}).sort(),
            [...peers.values()]
              .filter((c) => c.State.Running && Object.hasOwn(c.NetworkSettings.Networks, n.Name))
              .map((c) => c.Id)
              .sort(),
          ),
        );
      }
      need(
        equal(
          lines(lists[2]),
          [...peers.values()]
            .map((c) => [c.Id, c.Name.slice(1), PROJECT].join('\t'))
            .concat(activeHelper ? [[activeHelper.id, activeHelper.name, PROJECT].join('\t')] : [])
            .sort(),
        ),
      );

      if (activeHelper) {
        const c = containers.get(activeHelper.id);
        validateCurrentPublicLlmHelper(c, activeHelper.name, images.api, 'backup', activeHelper.mode);

        if (activeHelper.control) {
          need(hash(helperAuthorityProjection(c)) === activeHelper.control);
        }

        if (activeHelper.mode === 'running' && activeHelper.execution) {
          need(equal([c.Created, c.State.StartedAt, c.State.Pid, c.RestartCount], activeHelper.execution));
        }

        if (activeHelper.mode === 'exited') {
          need(c.State.ExitCode === 0 && c.State.StartedAt === activeHelper.execution[1]);
        }
      }

      for (const [i, { volume, all }] of userRequests.entries()) {
        const wanted = [...peers.values()]
          .filter(
            (c) => (all || c.State.Running) && c.Mounts.some((m) => m.Type === 'volume' && m.Name === volume),
          )
          .map((c) => c.Id);

        if (
          activeHelper &&
          (all || activeHelper.mode === 'running') &&
          [PROJECT + '_auth_accounts', PROJECT + '_scan_ledger'].includes(volume)
        ) {
          wanted.push(activeHelper.id);
        }

        need(equal(lines(lists[i + 3]), wanted.sort()));
      }
      fence();
    };
    phase = 'repeated-metadata';
    await verify();
    const authority = {
      version: 1,
      audit: INCIDENT.audit,
      reviewer: INCIDENT.reviewer,
      authority: 'observed-original-ids-published-v6-and-new-fenced-stores',
      source: source.digest,
      entry: self.sha256,
      daemon: INCIDENT.daemon,
      endpoint: marker.endpoint,
      selection,
      profile,
      pins,
      events,
      peers: [...peers].map(([name, c]) => ({
        name,
        id: c.Id,
        image: c.Image,
        control: control(c),
        epoch: epoch(c),
      })),
      networks: inventory.networks,
      volumes: inventory.volumes,
      originalEvidence: originals.map((p) => ({
        path: p.path.slice(statePath.length + 1),
        identity: p.identity,
        digest: hash(p.bytes),
      })),
      jwtIdentity: stamp(fs.lstatSync(join(statePath, 'scan-jwt'))),
    };
    const review = hash(authority),
      DB = requireApi('better-sqlite3');
    let nextSnapshot = 0;
    const record = (name, value) => {
      fence();
      const p = join(attempt, name);
      writeExclusive(p, JSON.stringify(value), 0o600);
      syncDirectory(attempt);
      records.push(privateFile(p, 4 * 1024 ** 2));
    };
    const snapshot = async (label) => {
      phase = 'snapshot-' + label;
      need(label === phases[nextSnapshot]);
      await verify();
      snapshots.forEach((p) => p.verifyBytes());
      const output = join(attempt, label);
      fs.mkdirSync(output, { mode: 0o700 });
      snapshotDirectories.push(label);
      syncDirectory(attempt);
      const name = PROJECT + '-llm-' + review.slice(0, 32) + '-' + label,
        image = images.api;
      record('helper-' + label + '-submission.json', {
        version: 1,
        name,
        image: image.Id,
        purpose: 'backup',
      });
      const id = (await dispatch(currentPublicLlmHelperArguments(name, image.Id, 'backup'))).trim();
      need(hex(id));
      activeHelper = { id, name, mode: 'created' };
      record('helper-' + label + '.json', { id, image: image.Id });
      const check = async (mode) => {
        const c = await one('container', id);
        need(c.Id === id);
        validateCurrentPublicLlmHelper(c, name, image, 'backup', mode);
        const h = hash(helperAuthorityProjection(c));

        if (activeHelper.control) {
          need(h === activeHelper.control);
        } else {
          activeHelper.control = h;
        }

        if (mode === 'running') {
          const e = [c.Created, c.State.StartedAt, c.State.Pid, c.RestartCount];

          if (activeHelper.execution) {
            need(equal(e, activeHelper.execution));
          } else {
            activeHelper.execution = e;
          }
        }

        if (mode === 'exited') {
          need(c.State.ExitCode === 0 && c.State.StartedAt === activeHelper.execution[1]);
        }

        for (const m of c.Mounts.filter((m) => m.Type === 'volume')) {
          need(
            inventory.volumes.some(
              (v) => v.Name === m.Name && v.Mountpoint === m.Source && m.Driver === 'local',
            ),
          );
        }
        await verify();
      };
      await check('created');
      record('helper-' + label + '-start-submission.json', { id });
      await dispatch(['container', 'start', id]);
      activeHelper.mode = 'running';
      await check('running');
      const end = now() + 120000;
      for (;;) {
        await check('running');
        const r = parse(
          await dispatch([
            'container',
            'exec',
            id,
            'node',
            '-e',
            "const fs=require('node:fs');try{process.stdout.write(fs.readFileSync('/backup/ready.json','utf8'));}catch{process.stdout.write('{}');}",
          ]),
        );

        if (r.ready === true) {
          need(r.llmPresent === true);
          break;
        }

        need(now() < end);
        await sleep(1000);
      }
      for (const group of ['core', 'llm']) {
        const dir = join(output, group);
        fs.mkdirSync(dir, { mode: 0o700 });
        syncDirectory(output);
        const read = (request) =>
          readCurrentBackupExport({
            request,
            check: () => check('running'),
            dispatch: (r) =>
              dispatch([
                'container',
                'exec',
                id,
                'node',
                '-e',
                PUBLIC_LLM_EXPORT_PROGRAM,
                JSON.stringify({ group, request: r }),
              ]),
            phase: label,
            group,
          });
        const manifest = await read({ action: 'manifest' });
        validateExportManifest(manifest);
        writeExclusive(join(dir, 'private-manifest.json'), JSON.stringify(manifest), 0o600);
        syncDirectory(dir);
        for (const role of ['auth', 'ledger']) {
          await transferCurrentBackupSnapshot({
            dir,
            role,
            manifest,
            readChunk: read,
            verify: () => check('running'),
            phase: label,
            group,
          });
        }
        need(equal(manifest, await read({ action: 'manifest' })));
        syncDirectory(dir);
      }
      await check('running');
      record('helper-' + label + '-stop-submission.json', { id });
      await dispatch(['container', 'stop', '--time', '10', id], { timeout: 20000 });
      activeHelper.mode = 'exited';
      await check('exited');
      record('helper-' + label + '-remove-submission.json', { id });
      await dispatch(['container', 'rm', id]);
      activeHelper = null;
      record('helper-' + label + '-retired.json', { id, exit: 0 });
      await verify();
      for (const group of ['core', 'llm']) {
        need(equal(names(join(output, group)), ['auth.sqlite', 'ledger.sqlite', 'private-manifest.json']));
      }
      const proof = await readOpenAiRestoreBaseline(output, DB);
      snapshots.push(proof);
      const ReadDB = sealedSnapshotDatabase(DB),
        auth = new ReadDB(join(output, 'core/auth.sqlite'), { readonly: true, fileMustExist: true });
      try {
        need(publicAuthSchema(auth) === 2);
      } finally {
        auth.close();
      }
      nextSnapshot++;
      record('verified-' + label + '.json', {
        version: 1,
        stores: proof.value,
        authSchema: 'A2',
        equalB0: nextSnapshot === 1 || sameStores(snapshots[0].value, proof.value),
      });

      return proof.value;
    };
    const start = async (n) => {
      phase = 'start-' + n;
      need(['egress', 'worker', 'api', 'web'].includes(n));
      await verify();
      snapshots.forEach((p) => p.verifyBytes());
      const previous = peers.get(n);
      validateIncidentState(previous, false);
      record('start-' + n + '-submission.json', {
        id: previous.Id,
        image: previous.Image,
        operation: 'start-same-id',
      });
      await dispatch(['container', 'start', previous.Id]);
      const c = await one('container', previous.Id);
      need(
        c.Id === previous.Id &&
          control(c) === control(previous) &&
          c.State.StartedAt !== previous.State.StartedAt,
      );
      validateIncidentState(c, true);
      validatePublicLlmContainer(
        c,
        n,
        model.services[n],
        images[n],
        model,
        { secret: captured.jwt, images },
        selection,
      );
      peers.set(n, c);
      record('started-' + n + '.json', { id: c.Id, epoch: epoch(c) });
      await verify();
    };
    const ready = async (n) => {
      phase = 'ready-' + n;
      const end = now() + 120000;
      for (;;) {
        need(now() < end);
        await verify();

        if (n === 'web') {
          for (const [p, status] of [
            ['/', 200],
            ['/api/v1/auth/me', 401],
          ]) {
            const r = await request('http://127.0.0.1:8081' + p, {
              redirect: 'error',
              signal: AbortSignal.timeout(5000),
            });
            await r.body?.cancel();
            need(r.status === status);
          }
          record('ready-web.json', { web: 200, auth: 401 });

          return;
        }

        const previous = peers.get(n),
          c = await one('container', previous.Id);
        need(control(c) === control(previous) && equal(epoch(c), epoch(previous)));
        validateIncidentState(c, true);

        if (n === 'worker' || c.State.Health?.Status === 'healthy') {
          const receipt = await dispatch(
            [
              'container',
              'exec',
              c.Id,
              'node',
              '--import',
              'tsx',
              '--input-type=module',
              '-e',
              openAiRestoreReadyProgram(n),
            ],
            { timeout: Math.max(1, Math.floor(end - now())) },
          );
          const result = classifyOpenAiRestoreReadiness(receipt, profile.cve);
          await verify();

          if (result === 'READY') {
            if (n === 'api') {
              const after = await one('container', c.Id);
              need(
                equal(epoch(after), epoch(c)) &&
                  control(after) === control(c) &&
                  after.State.Health?.Status === 'healthy',
              );
              peers.set(n, after);
            }

            record('ready-' + n + '.json', { ready: true });

            return;
          }
        }

        await sleep(1000);
      }
    };
    const ops = {
      verify,
      snapshot,
      start,
      ready,
      async intent() {
        phase = 'intent';
        await verify();
        need(!claimed && !exists(attempt));
        fs.mkdirSync(attempt, { mode: 0o700 });
        syncDirectory(audit);
        claimed = true;
        attemptIdentity = directoryIdentity(attempt);
        record('authority.json', authority);
      },
      async finish() {
        phase = 'finish';
        await verify();
        need(nextSnapshot === 3 && !activeHelper);
        snapshots.forEach((p) => p.verifyBytes());
        for (const [n, c] of peers) {
          validateIncidentState(c, !n.endsWith('volume-init'));
        }
        need(peers.get('api').State.Health?.Status === 'healthy');
        record('restored-existing-v6.json', {
          version: 1,
          audit: INCIDENT.audit,
          review,
          source: source.digest,
          entry: self.sha256,
          outcome: 'restored-old-v6-maintenance-hold',
          preserved: true,
          authSchema: 'A2',
          migration: false,
          publishedProfileUnchanged: true,
          lockRetained: true,
          web: 200,
          auth: 401,
        });
      },
    };

    return {
      summary: {
        audit: INCIDENT.audit,
        reviewer: INCIDENT.reviewer,
        authority: review,
        source: source.digest,
        entry: self.sha256,
        services: 8,
        networks: 8,
        lifecycle: false,
      },
      async execute(binding) {
        need(equal(binding, { reviewer: INCIDENT.reviewer, authority: review, source: self.sha256 }));
        try {
          return await executeIncidentRestore(ops);
        } catch (e) {
          try {
            if (claimed) {
              record('failure.json', { version: 1, phase, reason: 'RESTORE_GUARD_OR_ACTION_FAILED' });
            }
          } catch {}
          throw reportError(e);
        }
      },
    };
  } catch (error) {
    throw reportError(error);
  }
}
export async function incidentRestoreCli(argv) {
  const [command, ...args] = argv;
  need(['check', 'restore'].includes(command));
  need(args[0] === '--audit' && args[1] === INCIDENT.audit);
  need(
    command === 'check'
      ? args.length === 2
      : args.length === 9 &&
          args[2] === '--review' &&
          args[3] === INCIDENT.reviewer &&
          args[4] === '--authority' &&
          hex(args[5]) &&
          args[6] === '--source' &&
          hex(args[7]) &&
          args[8] === '--ack-restore-old-v6-only',
  );
  const prepared = await prepareIncidentRestore();

  if (command === 'check') {
    return prepared.summary;
  }

  return prepared.execute({ reviewer: args[3], authority: args[5], source: args[7] });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  incidentRestoreCli(process.argv.slice(2))
    .then((v) => console.log(JSON.stringify(v)))
    .catch((e) => {
      console.error(
        JSON.stringify({
          outcome: 'RESTORE_REFUSED_OR_HOLD',
          phase: typeof e.phase === 'string' && /^[a-z-]+$/.test(e.phase) ? e.phase : 'admission',
          claimed: e.claimed === true,
          noRetry: true,
        }),
      );
      process.exitCode = 1;
    });
}
