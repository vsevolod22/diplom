import assert from 'node:assert/strict';
import type { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { PassThrough } from 'node:stream';
import test, { type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { scanSbomPinned } from './sbom-worker.js';
import type { preflightVulnDbBundle } from './vuln-db-bundle.js';
import { scanVulnPinned, type VulnScanOptions } from './vuln-worker.js';

const job = {
  scanId: 'scan',
  attempts: 1,
  registry: 'registry-1.docker.io',
  repository: 'library/alpine',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  checks: '["sbom"]',
  scope: 'image',
} as const;
const failure = { ok: false, errorCode: 'SCAN_FAILED' };

function scanner(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const options = { signal: controller.signal, timeoutMs: 1000, cacheDir: '/tmp/cache' };
  const events: string[] = [];
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    kill: (signal: string) => events.push(signal),
  });
  const lifecycle = {
    spawn: (() => child) as unknown as typeof spawn,
    stopWorker: () => events.push('stop'),
  };

  return { controller, options, events, child, lifecycle };
}

test('SBOM pre-abort handles synchronous close inside kill before the fallback is armed', async (t) => {
  const { controller, options, events, child, lifecycle } = scanner(t);
  controller.abort();
  child.kill = (signal) => {
    child.emit('close', 0);

    return events.push(signal);
  };
  assert.deepEqual(await scanSbomPinned(job, options, lifecycle), failure);
  t.mock.timers.tick(1999);
  assert.deepEqual(events, ['SIGKILL', 'stop']);
  t.mock.timers.tick(1);
  assert.deepEqual(events, ['SIGKILL', 'stop', 'stop']);
});

test('SBOM cumulative overflow kills once; timeout still wins if close is delayed', async (t) => {
  const { options, events, child, lifecycle } = scanner(t);
  const pending = scanSbomPinned(job, options, lifecycle);
  child.stdout.write(Buffer.alloc(1_999_999));
  child.stdout.write(' ');
  assert.deepEqual(events, []);
  child.stdout.write(' ');
  assert.deepEqual(events, ['SIGKILL']);
  child.emit('error', new Error('late error'));
  t.mock.timers.tick(1000);
  child.emit('close', 0);
  assert.deepEqual(await pending, { ok: false, errorCode: 'SCAN_TIMEOUT' });
  t.mock.timers.tick(2000);
  assert.deepEqual(events, ['SIGKILL']);
});

function vulnScanner(t: TestContext) {
  const fake = scanner(t);
  // Model the same files at both mount points without touching the host's /tmp.
  const stat = async (path: string) => ({
    dev: 1,
    ino: path.endsWith('trivy.db') ? 1 : 2,
    isFile: () => !path.endsWith('/db'),
    isDirectory: () => path.endsWith('/db'),
    isSymbolicLink: () => false,
  });
  t.mock.method(fs, 'stat', stat);
  t.mock.method(fs, 'lstat', stat);
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const now = Date.now();
  const identity = {
    updatedAt: new Date(now).toISOString(),
    downloadedAt: new Date(now).toISOString(),
    nextUpdate: new Date(now + 86_400_000).toISOString(),
  };
  const options = { ...fake.options, releaseDir: '/release', trust: {} } as VulnScanOptions;
  const preflight = t.mock.fn(async () => ({ identity }));
  const start = () =>
    scanVulnPinned({ ...job, checks: '["vuln"]' }, options, {
      ...fake.lifecycle,
      preflight: preflight as unknown as typeof preflightVulnDbBundle,
    });

  return { ...fake, start, preflight };
}

test('vuln abort inside spawn survives a throwing kill and waits for close', async (t) => {
  const { start, controller, child, events, lifecycle, preflight } = vulnScanner(t);
  lifecycle.spawn = (() => {
    controller.abort();

    return child;
  }) as unknown as typeof spawn;
  child.kill = (signal) => {
    events.push(signal);
    throw new Error('kill failed');
  };
  const pending = start();
  await setImmediate();
  assert.deepEqual(events, ['SIGKILL', 'stop']);
  t.mock.timers.tick(2000);
  assert.deepEqual(events, ['SIGKILL', 'stop', 'stop']);
  child.emit('close', 0);
  assert.deepEqual(await pending, { ok: false, errorCode: 'SCAN_TIMEOUT' });
  assert.equal(preflight.mock.callCount(), 1);
});

function cleanReport() {
  const image = `${job.registry}/${job.repository}@${job.digest}`;

  return JSON.stringify({
    SchemaVersion: 2,
    ArtifactType: 'container_image',
    ArtifactName: image,
    Metadata: {
      RepoDigests: [image],
      ImageConfig: { os: 'linux', architecture: 'amd64' },
      OS: { Family: 'alpine', Name: '3.21.3' },
    },
    Results: [
      {
        Target: 'alpine:3.21.3',
        Class: 'os-pkgs',
        Type: 'alpine',
        Packages: [{ Name: 'busybox', Version: '1.36.1-r2' }],
      },
    ],
  });
}

test('vuln close disarms the timeout but keeps abort active through DB revalidation', async (t) => {
  const { start, controller, child, events, preflight } = vulnScanner(t);
  const pending = start();
  await setImmediate();
  child.stdout.write(cleanReport());
  child.emit('close', 0);
  assert.equal(preflight.mock.callCount(), 2);
  t.mock.timers.tick(3000);
  assert.deepEqual(events, []);
  controller.abort();
  assert.deepEqual(events, ['SIGKILL', 'stop']);
  assert.deepEqual(await pending, failure);
  t.mock.timers.tick(2000);
  assert.deepEqual(events, ['SIGKILL', 'stop']);
});

test('vuln accepts exactly the byte cap and ignores abort and error after completion', async (t) => {
  const { start, controller, child, events } = vulnScanner(t);
  const pending = start();
  await setImmediate();
  const report = Buffer.from(cleanReport());
  child.stdout.write(report);
  child.stdout.write(Buffer.alloc(8_000_000 - report.length, ' '));
  child.emit('close', 0);
  assert.equal((await pending).ok, true);
  controller.abort();
  child.emit('error', new Error('late error'));
  t.mock.timers.tick(3000);
  assert.deepEqual(events, []);
});
