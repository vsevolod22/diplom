import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { NestFactory } from '@nestjs/core';
import Database from 'better-sqlite3';
import { AuthModule } from './auth.module.js';

const origin = 'https://account.example.invalid';
const route = '/api/v1/auth/report-preferences';
const revision = 'report-automation-v4-remediation';
const password = 'synthetic-account-password-1234';

async function serve() {
  const app = await NestFactory.create(AuthModule, { logger: false });
  await app.listen(0, '127.0.0.1');

  return { app, base: `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}` };
}

async function expectResponse(response: Response, status: number, body: unknown) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), body);
}

test('report preferences are cookie-owned, isolated per account and durable across API restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'report-preferences-'));
  const path = join(dir, 'auth.sqlite');
  const environment = {
    AUTH_DB_PATH: path,
    AUTH_ORIGIN: origin,
    SCAN_LEDGER_PATH: join(dir, 'scans.sqlite'),
  };
  const previous = Object.entries(environment).map(([key, value]) => {
    const old = process.env[key];
    process.env[key] = value;

    return [key, old] as const;
  });
  let server: Awaited<ReturnType<typeof serve>> | undefined;
  let db: Database.Database | undefined;
  try {
    server = await serve();
    let base = server.base;
    const auth = (action: string, input: unknown, cookie = '') =>
      fetch(`${base}/api/v1/auth/${action}`, {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
    async function session(action: 'register' | 'login', email: string) {
      const response = await auth(action, { email, password });
      assert.equal(response.status, action === 'register' ? 201 : 200);
      const user = (await response.json()) as { id: string };
      const cookie = response.headers.get('set-cookie')?.split(';')[0];
      assert.ok(cookie);

      return { subject: user.id, cookie };
    }

    const a = await session('register', 'owner-a@example.invalid');
    const a2 = await session('login', 'owner-a@example.invalid');
    const b = await session('register', 'owner-b@example.invalid');
    assert.equal(a.subject, a2.subject);
    assert.notEqual(a.cookie, a2.cookie);
    assert.notEqual(a.subject, b.subject);

    const get = (cookie = '', suffix = '') => fetch(`${base}${route}${suffix}`, { headers: { cookie } });
    const put = (cookie: string, input: unknown, headers: Record<string, string> = {}, suffix = '') =>
      fetch(`${base}${route}${suffix}`, {
        method: 'PUT',
        headers: { origin, cookie, 'content-type': 'application/json', ...headers },
        body: JSON.stringify(input),
      });
    const defaultFor = (subject: string) => ({
      subject,
      language: 'original',
      autoSummary: false,
      revision: null,
    });
    const savedA = { subject: a.subject, language: 'ru', autoSummary: true, revision };
    const savedB = { subject: b.subject, language: 'ru', autoSummary: false, revision };
    const updatedA = { ...savedA, language: 'original', autoSummary: false };

    const observer = (db = new Database(path, { readonly: true, fileMustExist: true }));
    const rows = () => observer.prepare('SELECT * FROM account_report_preferences ORDER BY user_id').all();
    const unrelatedRows = () =>
      [
        'users',
        'sessions',
        'trusted_sessions',
        'browser_access',
        'user_auth_state',
        'auth_attempts',
        'password_resets',
      ].map((table) => observer.prepare(`SELECT * FROM ${table} ORDER BY 1`).all());
    const before = unrelatedRows();
    for (const account of [a, a2, b]) {
      await expectResponse(await get(account.cookie), 200, defaultFor(account.subject));
    }
    assert.deepEqual(rows(), [], 'GET must not materialize defaults or import preferences');

    await expectResponse(await get(), 401, { errorCode: 'UNAUTHORIZED' });
    await expectResponse(await put('', savedA), 401, { errorCode: 'UNAUTHORIZED' });
    await expectResponse(await get(a.cookie, `?subject=${b.subject}`), 400, { errorCode: 'INVALID_INPUT' });
    await expectResponse(await put(a.cookie, savedA, {}, `?subject=${b.subject}`), 400, {
      errorCode: 'INVALID_INPUT',
    });
    await expectResponse(await put(a.cookie, savedA, { origin: 'https://other.example.invalid' }), 403, {
      errorCode: 'INVALID_ORIGIN',
    });
    await expectResponse(await put(a.cookie, savedA, { origin: '' }), 403, { errorCode: 'INVALID_ORIGIN' });
    await expectResponse(await put(a.cookie, savedA, { 'content-type': 'text/plain' }), 415, {
      errorCode: 'INVALID_CONTENT_TYPE',
    });
    await expectResponse(await put(a.cookie, { ...savedA, subject: 'a'.repeat(513) }), 415, {
      errorCode: 'INVALID_CONTENT_TYPE',
    });
    await expectResponse(
      await fetch(`${server.base}${route}`, {
        method: 'PUT',
        headers: { origin, cookie: a.cookie, 'content-type': 'application/json', 'content-encoding': 'gzip' },
        body: new Uint8Array(gzipSync(JSON.stringify(savedA))),
      }),
      415,
      { errorCode: 'INVALID_CONTENT_TYPE' },
    );
    for (const input of [
      [savedA],
      { ...savedA, extra: true },
      { ...savedA, subject: undefined },
      { ...savedA, subject: 1 },
      { ...savedA, language: 'en' },
      { ...savedA, autoSummary: 'true' },
      { ...savedA, revision: null },
      { ...savedA, revision: 'old-revision' },
    ]) {
      await expectResponse(await put(a.cookie, input), 400, { errorCode: 'INVALID_INPUT' });
    }
    assert.deepEqual(rows(), [], 'rejected requests must not write');

    await expectResponse(await put(a.cookie, savedA), 200, savedA);
    await expectResponse(await get(a2.cookie), 200, savedA);
    await expectResponse(await get(b.cookie), 200, defaultFor(b.subject));
    await expectResponse(await put(b.cookie, savedB), 200, savedB);
    await expectResponse(await put(a.cookie, { ...savedA, subject: b.subject }), 403, {
      errorCode: 'SUBJECT_MISMATCH',
    });
    await expectResponse(await get(a.cookie), 200, savedA);
    await expectResponse(await get(b.cookie), 200, savedB);
    await expectResponse(await put(a2.cookie, updatedA), 200, updatedA);
    await expectResponse(await get(a.cookie), 200, updatedA);
    assert.deepEqual(
      rows(),
      [updatedA, savedB]
        .map((p) => ({
          user_id: p.subject,
          language: p.language,
          auto_summary: Number(p.autoSummary),
          revision,
        }))
        .sort((left, right) => left.user_id.localeCompare(right.user_id)),
    );
    assert.deepEqual(unrelatedRows(), before);

    for (const alias of [`${route}/`, `${route}/extra`, route.toUpperCase()]) {
      assert.equal((await fetch(`${base}${alias}`, { headers: { cookie: a.cookie } })).status, 404);
      assert.equal(
        (
          await fetch(`${base}${alias}`, {
            method: 'PUT',
            headers: { origin, cookie: a.cookie, 'content-type': 'application/json' },
            body: JSON.stringify(savedA),
          })
        ).status,
        404,
      );
    }
    for (const method of ['HEAD', 'POST', 'PATCH', 'DELETE']) {
      assert.equal(
        (await fetch(`${server.base}${route}`, { method, headers: { cookie: a.cookie } })).status,
        404,
      );
    }

    await server.app.close();
    server = await serve();
    base = server.base;
    await expectResponse(await get(a.cookie), 200, updatedA);
    await expectResponse(await get(b.cookie), 200, savedB);
    assert.deepEqual(unrelatedRows(), before);
    assert.equal((await auth('logout', {}, a.cookie)).status, 204);
    await expectResponse(await get(a.cookie), 401, { errorCode: 'UNAUTHORIZED' });
    await expectResponse(await put(a.cookie, savedA), 401, { errorCode: 'UNAUTHORIZED' });
    await expectResponse(await get(a2.cookie), 200, updatedA);
  } finally {
    db?.close();
    await server?.app.close();
    for (const [key, value] of previous) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
