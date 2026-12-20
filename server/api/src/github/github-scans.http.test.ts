import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AuthStore } from '../auth/auth.store.js';
import { LedgerStore } from '../ledger/ledger-store.js';
import { configurePublicImageIngress, PublicImageModule } from '../oci/public-image.module.js';
import { consumeGitHubScan, scanGitHubCommit } from './github-source-worker.js';
import { parseGitHubCommitUrl } from './github-commit-reference.js';
import type { GitHubScan } from './github-report.js';

const origin = 'http://127.0.0.1:8081';
const password = 'disposable-source-1234';

function commitFixture(directory: string) {
  const work = join(directory, 'fixture');
  mkdirSync(work, { mode: 0o700 });
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        ...args,
      ],
      {
        cwd: work,
        maxBuffer: 256 * 1024,
        timeout: 5000,
        env: {
          PATH: process.env.PATH,
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_CONFIG_GLOBAL: '/dev/null',
          LC_ALL: 'C',
        },
      },
    );
  git('init', '--quiet', '--template=');
  writeFileSync(join(work, 'Dockerfile'), 'FROM scratch\nUSER root\n', { mode: 0o600 });
  writeFileSync(join(work, 'README.md'), 'Source scan fixture, not runtime evidence.\n', { mode: 0o600 });
  git('add', 'Dockerfile', 'README.md');
  git('commit', '--quiet', '-m', 'Fixture source');
  const sha = git('rev-parse', 'HEAD').toString('ascii').trim();

  return {
    commitUrl: `https://github.com/example/project/commit/${sha}`,
    archive: git('archive', '--format=tar.gz', '--prefix=project/', sha),
  };
}

test('public browser GitHub route fences writes, reports by commit, and reads the saved result after API restart', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'diplom-github-http-'));
  const { commitUrl, archive } = commitFixture(directory);
  const env = {
    AUTH_DB_PATH: join(directory, 'auth.sqlite'),
    AUTH_ORIGIN: origin,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_LEDGER_PATH: join(directory, 'ledger.sqlite'),
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
    LLM_ENABLED: 'false',
  };
  const previous = Object.entries(env).map(([name]) => [name, process.env[name]] as const);
  Object.assign(process.env, env);
  let app: NestExpressApplication | undefined;
  t.after(async () => {
    await app?.close();
    for (const [name, value] of previous) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
    rmSync(directory, { recursive: true, force: true });
  });

  async function start() {
    app = await NestFactory.create<NestExpressApplication>(PublicImageModule, {
      logger: false,
      bodyParser: false,
    });
    configurePublicImageIngress(app);
    await app.listen(0, '127.0.0.1');

    return `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api/v1`;
  }

  let base = await start();
  async function owner(name: string) {
    const email = `${name}@example.test`;
    const user = await app!.get(AuthStore).register(email, password);
    assert.ok(user);
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(response.status, 200);
    await response.body?.cancel();

    return { subject: user.id, cookie: response.headers.get('set-cookie')!.split(';')[0] };
  }

  const alice = await owner('owner');
  const bob = await owner('other');
  const path = '/browser/github-scans';
  const payload = { commitUrl, authorized: true, idempotencyKey: randomUUID() };
  const post = (body: unknown, cookie = alice.cookie, suffix = '', requestOrigin = origin) =>
    fetch(base + path + suffix, {
      method: 'POST',
      headers: { origin: requestOrigin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const get = (suffix = '', cookie = alice.cookie) => fetch(base + path + suffix, { headers: { cookie } });

  assert.equal((await get('', '')).status, 401);
  assert.equal((await post({ ...payload, authorized: false })).status, 400);
  assert.equal((await post(payload, alice.cookie, '', 'http://other.example.test')).status, 403);
  const created = await post(payload);
  assert.equal(created.status, 202);
  const { scanId } = (await created.json()) as { scanId: string };
  const duplicate = await post(payload);
  assert.equal(duplicate.status, 202);
  assert.deepEqual(await duplicate.json(), { scanId });
  assert.equal(
    (await post({ ...payload, commitUrl: `https://github.com/example/project/commit/${'f'.repeat(40)}` }))
      .status,
    409,
  );

  const ledger = app!.get(LedgerStore).ledger!;
  const job = ledger.claim()!;
  assert.equal(job.scanId, scanId);
  assert.equal(((await (await get(`/${scanId}`)).json()) as GitHubScan).state, 'running');
  const secondCommitUrl = `https://github.com/example/project/commit/${'b'.repeat(40)}`;
  const second = await post({ ...payload, commitUrl: secondCommitUrl, idempotencyKey: randomUUID() });
  assert.equal(second.status, 202);
  const { scanId: secondId } = (await second.json()) as { scanId: string };
  assert.notEqual(secondId, scanId);
  assert.equal(((await (await get(`/${secondId}`)).json()) as GitHubScan).state, 'queued');

  const third = await post({
    ...payload,
    commitUrl: `https://github.com/example/project/commit/${'c'.repeat(40)}`,
    idempotencyKey: randomUUID(),
  });
  assert.equal(third.status, 429);
  assert.equal(third.headers.get('x-scan-limit'), 'github-active');
  assert.equal(third.headers.get('retry-after'), null);
  assert.deepEqual(await third.json(), { errorCode: 'GITHUB_SCAN_CAPACITY' });
  const replayAtCapacity = await post(payload);
  assert.equal(replayAtCapacity.status, 202);
  assert.deepEqual(await replayAtCapacity.json(), { scanId });

  assert.equal((await post({}, alice.cookie, `/${secondId}/cancel`)).status, 200);
  assert.equal((await get(`/${scanId}`, bob.cookie)).status, 404);
  assert.equal((await post({}, bob.cookie, `/${scanId}/cancel`)).status, 404);

  const lunaPath = `/${scanId}/luna/advisory-1`;
  assert.equal((await get(lunaPath, bob.cookie)).status, 404);
  const rawLuna = (body: string) =>
    fetch(base + path + lunaPath, {
      method: 'POST',
      headers: { origin, cookie: alice.cookie, 'content-type': 'application/json' },
      body,
    });
  for (const [body, status] of [
    ['{"fixture":', 400],
    ['{}'.padEnd(1025), 413],
  ] as const) {
    const rejected = await rawLuna(body);
    assert.equal(rejected.status, status);
    assert.equal(rejected.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await rejected.json(), { errorCode: 'LLM_INVALID_REQUEST' });
  }
  const acceptedIntake = await rawLuna('{}'.padEnd(1024));
  assert.equal(acceptedIntake.status, 409);
  assert.deepEqual(await acceptedIntake.json(), { errorCode: 'LLM_REPORT_UNAVAILABLE' });
  const fullIntake = await fetch(base + path + `/${scanId}/luna/advisory-all`, {
    method: 'POST',
    headers: { origin, cookie: alice.cookie, 'content-type': 'application/json' },
    body: '{}'.padEnd(1024),
  });
  assert.equal(fullIntake.status, 409);
  assert.deepEqual(await fullIntake.json(), { errorCode: 'LLM_REPORT_UNAVAILABLE' });

  let acquisitions = 0;
  let downloading: GitHubScan | undefined;
  await consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
    scanGitHubCommit(reference, options, async (requested) => {
      acquisitions++;
      assert.equal(requested.url, commitUrl);
      downloading = (await (await get(`/${scanId}`)).json()) as GitHubScan;

      return archive;
    }),
  );
  assert.equal(downloading?.stage, 'download');
  assert.match(downloading?.stageUpdatedAt ?? '', /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const saved = (await (await get(`/${scanId}`)).json()) as GitHubScan;
  assert.equal(saved.state, 'partial', 'fixture contains no npm or pnpm lockfile');
  assert.equal(Object.hasOwn(saved, 'stageUpdatedAt'), false);
  assert.equal(saved.report?.dependencies.outcome, 'unsupported');
  assert.equal(saved.report?.commitUrl, commitUrl);
  assert.equal(saved.report?.configuration.outcome, 'checked');
  assert.ok(saved.report?.configuration.findings.length);
  const fullContext = (await (await get(`/${scanId}/luna/advisory-all`)).json()) as {
    scanId: string;
    findingId: string;
    reportVersion: string;
    admission: string;
  };
  assert.equal(fullContext.scanId, scanId);
  assert.equal(fullContext.findingId, 'advisory-all');
  assert.match(fullContext.reportVersion, /^[a-f0-9]{64}$/);
  assert.equal(fullContext.admission, 'unavailable');
  assert.equal((await get(`/${scanId}/llm/readiness`)).status, 200);
  assert.equal((await post({}, alice.cookie, `/${scanId}/cancel`)).status, 409);
  assert.equal(
    (await fetch(`${base}/browser/scans/${scanId}`, { headers: { cookie: alice.cookie } })).status,
    404,
  );
  assert.deepEqual(
    (await (await fetch(`${base}/browser/scans`, { headers: { cookie: alice.cookie } })).json()).scans,
    [],
  );
  assert.deepEqual((await (await get('', bob.cookie)).json()).scans, []);

  await app!.close();
  app = undefined;
  base = await start();
  assert.deepEqual(await (await get(`/${scanId}`)).json(), saved);
  assert.equal(acquisitions, 1);
  const queue = app!.get(LedgerStore).ledger!;
  const reference = parseGitHubCommitUrl(commitUrl)!;
  const jobs = Array.from({ length: 20 }, (_, i) =>
    queue.enqueueGitHubScan(`owner-${i}`, randomUUID(), reference),
  );
  const next = { ...payload, idempotencyKey: randomUUID() };
  const full = await post(next);
  assert.equal(full.status, 429);
  assert.equal(full.headers.get('x-scan-limit'), 'capacity');
  assert.equal(full.headers.get('retry-after'), '5');
  assert.deepEqual(await (await post(payload)).json(), { scanId });
  queue.cancelGitHubScan(jobs[0].scanId, 'owner-0');
  const retry = await post(next);
  assert.equal(retry.status, 202);
  assert.deepEqual(await (await post(next)).json(), await retry.json());
});
