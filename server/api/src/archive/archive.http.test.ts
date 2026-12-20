import 'reflect-metadata';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { NestFactory } from '@nestjs/core';
import { ScansModule } from '../scans/scans.module.js';
import { checkIds, MAX_SIGNATURE_BYTES } from './contract.js';
import { archiveJobSchema } from './public-contract.js';
import { createArchiveWorker } from './worker.js';
import { hex, tar } from './test-tar.js';

function form() {
  const layer = tar(['root/private-path/.env', 'sensitive-marker']);
  const config = Buffer.from(
    JSON.stringify({
      os: 'linux',
      architecture: 'amd64',
      config: { User: 'root' },
      rootfs: { type: 'layers', diff_ids: [`sha256:${hex(layer)}`] },
    }),
  );
  const Config = `${hex(config)}.json`;
  const archive = tar(
    ['manifest.json', JSON.stringify([{ Config, Layers: ['0/layer.tar'] }])],
    [Config, config],
    ['0/layer.tar', layer],
  );
  const body = new FormData();
  body.set('imageReference', 'local/test:1');
  body.set('archive', new Blob([new Uint8Array(archive)]), '../../ignored.tar');

  return body;
}

test(
  'authenticated upload, limits, ownership, cancellation and private cleanup across the worker socket',
  { timeout: 20000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'arc-'));
    const scratch = join(dir, 'work');
    await mkdir(scratch);
    const origin = 'http://127.0.0.1:8080';
    const env = {
      ARCHIVE_SOCKET: join(dir, 'archive.sock'),
      ARCHIVE_REPORTS_PATH: join(dir, 'reports.sqlite'),
      AUTH_DB_PATH: join(dir, 'auth.sqlite'),
      SCAN_LEDGER_PATH: join(dir, 'ledger.sqlite'),
      AUTH_ORIGIN: origin,
      AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
      SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    };
    const original = Object.keys(env).map((key) => [key, process.env[key]] as const);
    Object.assign(process.env, env);
    let hold = false;
    const worker = createArchiveWorker({
      scratch,
      tools: async ({ signal }) => {
        if (hold) {
          await delay(5000, undefined, { signal });
        }

        return {
          packages: [],
          checks: checkIds
            .slice(8)
            .map((id) => ({ id, state: 'unavailable', findings: [], summary: 'Нет локальной базы.' })),
        };
      },
    });
    t.after(async () => {
      worker.closeAllConnections();
      worker.close();
      for (const [key, value] of original) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
      await rm(dir, { recursive: true, force: true });
    });
    worker.listen(env.ARCHIVE_SOCKET);
    await once(worker, 'listening');
    const app = await NestFactory.create(ScansModule, { logger: false, abortOnError: false });
    try {
      await app.listen(0, '127.0.0.1');
      const base = (await app.getUrl()) + '/api/v1';
      const endpoint = base + '/browser/archive-scans';
      const json = { 'content-type': 'application/json' };
      async function register(email: string) {
        const r = await fetch(base + '/auth/register', {
          method: 'POST',
          headers: { origin, ...json },
          body: JSON.stringify({ email, password: 'synthetic-upload-password' }),
        });
        assert.equal(r.status, 201);

        return {
          origin,
          cookie: r.headers.get('set-cookie')!.split(';')[0],
          'X-Archive-Subject': ((await r.json()) as { id: string }).id,
        };
      }

      const a = await register('a@example.invalid');
      const b = await register('b@example.invalid');
      const upload = (body: FormData, headers = a) => fetch(endpoint, { method: 'POST', headers, body });
      const cancel = (id: string, headers = a) =>
        fetch(`${endpoint}/${id}/cancel`, { method: 'POST', headers: { ...headers, ...json }, body: '{}' });
      async function result(id: string) {
        for (let i = 0; i < 100; i++) {
          const r = await fetch(`${endpoint}/${id}`, { headers: a });
          assert.equal(r.headers.get('cache-control'), 'no-store');
          const job = archiveJobSchema.parse(await r.json());

          if (job.state !== 'running') {
            return job;
          }

          await delay(10);
        }
        throw new Error('No terminal report');
      }

      assert.equal((await fetch(endpoint)).status, 401);
      assert.equal((await upload(form(), { ...b, cookie: a.cookie })).status, 403);
      assert.equal((await upload(form(), { ...a, origin: 'https://example.invalid' })).status, 403);
      const oversized = form();
      oversized.set('signature', new Blob([new Uint8Array(MAX_SIGNATURE_BYTES + 1)]), 'image.sig');
      assert.equal((await upload(oversized)).status, 413);
      const duplicate = form();
      duplicate.append('archive', new Blob(['bad']), 'ignored.tar');
      assert.equal((await upload(duplicate)).status, 400);
      const invalid = form();
      invalid.set('archive', new Blob(['bad']), 'invalid.tar');
      const bad = await upload(invalid);
      assert.equal(bad.status, 202);
      assert.equal(
        (await result(((await bad.json()) as { scanId: string }).scanId)).errorCode,
        'INVALID_ARCHIVE',
      );
      const accepted = await upload(form());
      assert.equal(accepted.status, 202);
      const { scanId } = (await accepted.json()) as { scanId: string };
      const job = await result(scanId);
      assert.equal(job.state, 'partial');
      assert.equal(job.report?.checks.length, 16);
      assert.doesNotMatch(JSON.stringify(job), /sensitive-marker|private-path|ignored.tar/);
      assert.deepEqual(await readdir(scratch), []);
      assert.equal((await fetch(`${endpoint}/${scanId}`, { headers: b })).status, 404);
      assert.deepEqual(await (await fetch(endpoint, { headers: b })).json(), { scans: [] });
      hold = true;
      const next = await upload(form());
      const active = ((await next.json()) as { scanId: string }).scanId;
      assert.equal((await upload(form())).status, 429);
      assert.equal((await cancel(active, b)).status, 404);
      assert.equal((await cancel(active)).status, 200);
      assert.equal((await result(active)).state, 'cancelled');
      for (let i = 0; i < 100 && (await readdir(scratch)).length; i++) {
        await delay(10);
      }
      assert.deepEqual(await readdir(scratch), []);
    } finally {
      await app.close();
    }
  },
);
