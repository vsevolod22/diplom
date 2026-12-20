import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLegacyGatewayStop } from './public-llm-stand.mjs';
import {
  LEGACY_GATEWAY_STOP_IDS,
  LEGACY_GATEWAY_STOP_ACK,
  validateLegacyGatewayStopArchive,
} from './public-llm-deployment-catalog.mjs';
import { PUBLIC_IMAGE_OPERATIONS } from './public-llm-source-build.mjs';

function fixture(role = 'egress') {
  const [id, image] = LEGACY_GATEWAY_STOP_IDS[role],
    submittedMs = Date.UTC(2026, 10, 2, 15, 0, 0);
  const started = '2026-11-01T00:00:00Z',
    time = submittedMs / 1000;
  const before = {
    Id: id,
    Image: image,
    Name: `/dip-public-images-${role}-1`,
    Config: {
      Labels: { 'com.docker.compose.service': role },
      Env: ['PATH=/usr/bin', 'GPG_KEY=public-signing-identifier'],
      Entrypoint: null,
      Cmd: ['python', '-I', role === 'egress' ? 'proxy.py' : 'openrouter.py'],
    },
    HostConfig: { ReadonlyRootfs: true },
    Mounts: [],
    RestartCount: 0,
    State: {
      Running: true,
      Status: 'running',
      Pid: 5,
      ExitCode: 0,
      StartedAt: started,
      FinishedAt: '0001-01-01T00:00:00Z',
      OOMKilled: false,
      Error: '',
      Dead: false,
      Paused: false,
      Restarting: false,
    },
  };
  before.Path = before.Config.Cmd[0];
  before.Args = before.Config.Cmd.slice(1);
  const after = structuredClone(before);
  Object.assign(after.State, {
    Running: false,
    Status: 'exited',
    Pid: 0,
    ExitCode: 137,
    FinishedAt: new Date(submittedMs + 31000).toISOString(),
  });
  const events = [
    { action: 'kill', signal: '15', exit: null, id, time },
    { action: 'kill', signal: '9', exit: null, id, time: time + 30 },
    { action: 'die', signal: null, exit: '137', id, time: time + 31 },
  ];
  const writers = ['web', 'api', 'worker'].map((name) => ({
    Config: { Labels: { 'com.docker.compose.service': name } },
    RestartCount: 0,
    State: { Running: false, Status: 'exited', Pid: 0, ExitCode: 0, Error: '' },
  }));

  return { before, after, events, submittedMs, stopOutput: id + '\n', writers };
}

for (const role of ['egress', 'llm-egress']) {
  test(`legacy exact ${role} 137 event proof is accepted only with stopped clean writers`, () => {
    const f = fixture(role),
      proof = validateLegacyGatewayStop(f);
    assert.equal(proof.acknowledgement, LEGACY_GATEWAY_STOP_ACK);
    assert.equal(proof.id, LEGACY_GATEWAY_STOP_IDS[role][0]);
    assert.equal(proof.image, LEGACY_GATEWAY_STOP_IDS[role][1]);
    assert.equal(proof.stateless, true);
    assert.equal(proof.writersClean, true);
    const build = {
      version: 2,
      deployment: { prior: { version: 6 }, next: { operations: PUBLIC_IMAGE_OPERATIONS } },
      peers: [{ name: role, id: proof.id, image: proof.image, epoch: proof.stoppedEpoch }],
    };
    const archive = { version: 1, acknowledgement: LEGACY_GATEWAY_STOP_ACK, stops: [proof] };
    validateLegacyGatewayStopArchive(archive, build);
    for (const change of [
      (v) => {
        v.stops[0].id = 'a'.repeat(64);
      },
      (v) => {
        v.stops[0].image = 'sha256:' + 'a'.repeat(64);
      },
      (v) => {
        v.stops[0].events.pop();
      },
      (v) => {
        v.stops[0].writersClean = false;
      },
      (v) => {
        v.stops[0].stoppedEpoch[4] = 1;
      },
      (v) => {
        v.stops[0].extra = true;
      },
      (v) => {
        v.stops.push(v.stops[0]);
      },
      (v) => {
        delete v.acknowledgement;
      },
    ]) {
      const bad = structuredClone(archive);
      change(bad);
      assert.throws(() => validateLegacyGatewayStopArchive(bad, build));
    }
    for (const change of [
      (b) => {
        b.deployment.prior.operations = PUBLIC_IMAGE_OPERATIONS;
      },
      (b) => {
        b.deployment.prior.version = 5;
      },
      (b) => {
        delete b.deployment.next.operations;
      },
      (b) => {
        b.peers[0].epoch[4] = 1;
      },
    ]) {
      const bad = structuredClone(build);
      change(bad);
      assert.throws(() => validateLegacyGatewayStopArchive(archive, bad));
    }
  });
}
const negatives = {
  api: (f) => {
    f.before.Config.Labels['com.docker.compose.service'] = 'api';
  },
  worker: (f) => {
    f.before.Config.Labels['com.docker.compose.service'] = 'worker';
  },
  'unexpected-id': (f) => {
    f.before.Id = f.after.Id = 'a'.repeat(64);
    f.stopOutput = f.before.Id;
    f.events.forEach((e) => {
      e.id = f.before.Id;
    });
  },
  'unexpected-image': (f) => {
    f.before.Image = f.after.Image = 'sha256:' + 'a'.repeat(64);
  },
  'before-mount': (f) => {
    f.before.Mounts = [{ Destination: '/data' }];
  },
  'after-mount': (f) => {
    f.after.Mounts = [{ Destination: '/data' }];
  },
  'writable-root': (f) => {
    f.before.HostConfig.ReadonlyRootfs = false;
  },
  'config-drift': (f) => {
    f.after.Config.Cmd.push('--extra');
  },
  'restart-before': (f) => {
    f.before.RestartCount = 1;
  },
  'restart-after': (f) => {
    f.after.RestartCount = 1;
  },
  'new-epoch': (f) => {
    f.after.State.StartedAt = '2026-11-02T00:00:00Z';
  },
  'oom-before': (f) => {
    f.before.State.OOMKilled = true;
  },
  'oom-after': (f) => {
    f.after.State.OOMKilled = true;
  },
  not137: (f) => {
    f.after.State.ExitCode = 143;
  },
  'wrong-stop-output': (f) => {
    f.stopOutput = 'different';
  },
  'missing-events': (f) => {
    f.events = [];
  },
  'extra-event': (f) => {
    f.events.push(f.events[2]);
  },
  'wrong-event-id': (f) => {
    f.events[1].id = 'a'.repeat(64);
  },
  'out-of-order': (f) => {
    f.events.reverse();
  },
  'wrong-signal': (f) => {
    f.events[0].signal = '9';
  },
  'too-early-kill': (f) => {
    f.events[1].time = f.events[0].time + 28;
  },
  'too-late-kill': (f) => {
    f.events[1].time = f.events[0].time + 41;
  },
  'too-late-die': (f) => {
    f.events[2].time = f.events[1].time + 6;
  },
  'finished-mismatch': (f) => {
    f.after.State.FinishedAt = '2026-11-02T00:00:00Z';
  },
  'writer-running': (f) => {
    f.writers[1].State.Running = true;
  },
  writer137: (f) => {
    f.writers[1].State.ExitCode = 137;
  },
  'worker-restarted': (f) => {
    f.writers[2].RestartCount = 1;
  },
  'writer-oom': (f) => {
    f.writers[0].State.OOMKilled = true;
  },
  'writer-missing': (f) => {
    f.writers.pop();
  },
  'credential-env': (f) => {
    f.before.Config.Env.push('API_TOKEN=synthetic');
    f.after.Config.Env.push('API_TOKEN=synthetic');
  },
};
for (const [name, change] of Object.entries(negatives)) {
  test(`legacy gateway exception refuses ${name}`, () => {
    const f = fixture();
    change(f);
    assert.throws(() => validateLegacyGatewayStop(f));
  });
}
