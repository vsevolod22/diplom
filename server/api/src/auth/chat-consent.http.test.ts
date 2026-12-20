import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import Database from 'better-sqlite3';
import { AuthModule } from './auth.module.js';
import { AuthStore, REPORT_PREFERENCES_REVISION, type ChatConsent } from './auth.store.js';

const origin = 'https://account.example.invalid';
const route = '/api/v1/auth/chat-consent';
const password = 'synthetic-account-password-1234';

async function serve() {
  const app = await NestFactory.create(AuthModule, { logger: false });
  await app.listen(0, '127.0.0.1');

  return { app, base: `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}` };
}

async function readResponse(response: Response, status: number): Promise<unknown> {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);

  return response.json();
}

async function expectResponse(response: Response, status: number, body: unknown) {
  assert.deepEqual(await readResponse(response, status), body);
}

async function expectWrite(response: Response, input: ChatConsent) {
  const body = await readResponse(response, 200);
  assert.ok(body && typeof body === 'object' && 'revision' in body && typeof body.revision === 'string');
  assert.match(body.revision, /^[0-9a-f]{32}$/);
  assert.notEqual(body.revision, input.revision);
  const saved = { ...input, revision: body.revision };
  assert.deepEqual(body, saved);

  return saved;
}

test('chat consent is cookie-owned and revision-fenced across sessions and restarts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chat-consent-'));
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
    const restart = async () => {
      await server?.app.close();
      server = await serve();
      base = server.base;
    };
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

    const owner = await session('register', 'owner@example.invalid');
    const secondSession = await session('login', 'owner@example.invalid');
    const other = await session('register', 'other@example.invalid');
    assert.equal(owner.subject, secondSession.subject);
    assert.notEqual(owner.cookie, secondSession.cookie);
    assert.notEqual(owner.subject, other.subject);

    const get = (cookie = '', suffix = '') => fetch(`${base}${route}${suffix}`, { headers: { cookie } });
    const put = (cookie: string, input: unknown, headers: Record<string, string> = {}, suffix = '') =>
      fetch(`${base}${route}${suffix}`, {
        method: 'PUT',
        headers: { origin, cookie, 'content-type': 'application/json', ...headers },
        body: JSON.stringify(input),
      });
    const noConsent = (subject: string) => ({ subject, policyVersion: null, revision: null });
    const grant = { ...noConsent(owner.subject), policyVersion: 'a'.repeat(64) };
    const conflict = { errorCode: 'CHAT_CONSENT_CHANGED' };
    const prefs = {
      subject: owner.subject,
      language: 'ru',
      autoSummary: true,
      revision: REPORT_PREFERENCES_REVISION,
    };
    await expectResponse(
      await fetch(`${base}/api/v1/auth/report-preferences`, {
        method: 'PUT',
        headers: { origin, cookie: owner.cookie, 'content-type': 'application/json' },
        body: JSON.stringify(prefs),
      }),
      200,
      prefs,
    );

    const observer = (db = new Database(path, { fileMustExist: true }));
    const rows = () => observer.prepare('SELECT * FROM account_chat_consent ORDER BY user_id').all();
    const unrelatedRows = () =>
      [
        'account_report_preferences',
        'users',
        'sessions',
        'trusted_sessions',
        'browser_access',
        'user_auth_state',
        'auth_attempts',
        'password_resets',
      ].map((table) => observer.prepare(`SELECT * FROM ${table} ORDER BY 1`).all());
    const before = unrelatedRows();
    // Simulate a pre-consent database with existing accounts, sessions and preferences.
    observer.exec('DROP TABLE account_chat_consent');
    await restart();
    assert.deepEqual(unrelatedRows(), before);
    for (const account of [owner, secondSession, other]) {
      await expectResponse(await get(account.cookie), 200, noConsent(account.subject));
    }
    assert.deepEqual(rows(), [], 'GET does not materialize consent');

    await expectResponse(await get(), 401, { errorCode: 'UNAUTHORIZED' });
    await expectResponse(await put('', grant), 401, { errorCode: 'UNAUTHORIZED' });
    await expectResponse(
      await fetch(`${base}${route}`, {
        headers: { authorization: `Bearer ${owner.cookie.split('=')[1]}` },
      }),
      401,
      { errorCode: 'UNAUTHORIZED' },
    );
    await expectResponse(await get(owner.cookie, `?subject=${other.subject}`), 400, {
      errorCode: 'INVALID_INPUT',
    });
    await expectResponse(await put(owner.cookie, grant, {}, '?foo=bar'), 400, { errorCode: 'INVALID_INPUT' });
    await expectResponse(await put(owner.cookie, grant, { origin: 'https://other.example.invalid' }), 403, {
      errorCode: 'INVALID_ORIGIN',
    });
    await expectResponse(
      await fetch(`${base}${route}`, {
        method: 'PUT',
        headers: { cookie: owner.cookie, 'content-type': 'application/json' },
        body: JSON.stringify(grant),
      }),
      403,
      { errorCode: 'INVALID_ORIGIN' },
    );
    await expectResponse(await put(owner.cookie, grant, { 'content-type': 'text/plain' }), 415, {
      errorCode: 'INVALID_CONTENT_TYPE',
    });
    await expectResponse(await put(owner.cookie, { ...grant, subject: 'x'.repeat(513) }), 415, {
      errorCode: 'INVALID_CONTENT_TYPE',
    });
    await expectResponse(
      await fetch(`${base}${route}`, {
        method: 'PUT',
        headers: {
          origin,
          cookie: owner.cookie,
          'content-type': 'application/json',
          'content-encoding': 'gzip',
        },
        body: new Uint8Array(gzipSync(JSON.stringify(grant))),
      }),
      415,
      { errorCode: 'INVALID_CONTENT_TYPE' },
    );
    for (const input of [
      [grant],
      { ...grant, extra: true },
      { ...grant, revision: undefined },
      { ...grant, policyVersion: undefined },
      { ...grant, subject: undefined },
      { ...grant, subject: 1 },
      { ...grant, policyVersion: true },
      { ...grant, policyVersion: 'a'.repeat(63) },
      { ...grant, policyVersion: 'a'.repeat(65) },
      { ...grant, policyVersion: 'A'.repeat(64) },
      { ...grant, policyVersion: 'g'.repeat(64) },
      { ...grant, policyVersion: `${'a'.repeat(63)}\n` },
      { ...grant, revision: true },
      { ...grant, revision: 'a'.repeat(31) },
      { ...grant, revision: 'a'.repeat(33) },
      { ...grant, revision: 'A'.repeat(32) },
      { ...grant, revision: `${'a'.repeat(31)}\n` },
    ]) {
      await expectResponse(await put(owner.cookie, input), 400, { errorCode: 'INVALID_INPUT' });
    }
    assert.equal(
      (
        await fetch(`${base}${route}`, {
          method: 'PUT',
          headers: { origin, cookie: owner.cookie, 'content-type': 'application/json' },
          body: '{',
        })
      ).status,
      400,
    );
    const getWithBody = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(
        `${base}${route}`,
        {
          headers: { cookie: owner.cookie, 'content-type': 'application/json', 'content-length': '2' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on('error', reject);
      req.end('{}');
    });
    assert.equal(getWithBody, 400);
    for (const suffix of ['/', '/extra']) {
      assert.equal((await get(owner.cookie, suffix)).status, 404);
      assert.equal((await put(owner.cookie, grant, {}, suffix)).status, 404);
    }
    assert.equal(
      (await fetch(`${base}${route.toUpperCase()}`, { headers: { cookie: owner.cookie } })).status,
      404,
    );
    for (const method of ['HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS']) {
      assert.equal(
        (await fetch(`${base}${route}`, { method, headers: { cookie: owner.cookie } })).status,
        404,
      );
    }
    await expectResponse(await put(owner.cookie, { ...grant, revision: '0'.repeat(32) }), 409, conflict);
    assert.deepEqual(rows(), [], 'rejected requests do not write');

    const saved = await expectWrite(await put(owner.cookie, grant), grant);
    await expectResponse(await get(secondSession.cookie), 200, saved);
    await expectResponse(await get(other.cookie), 200, noConsent(other.subject));
    const otherRevoke = noConsent(other.subject);
    const otherTombstone = await expectWrite(await put(other.cookie, otherRevoke), otherRevoke);
    await expectResponse(await get(other.cookie), 200, otherTombstone);
    const otherGrant = { ...otherTombstone, policyVersion: 'b'.repeat(64) };
    const otherSaved = await expectWrite(await put(other.cookie, otherGrant), otherGrant);
    await expectResponse(await put(other.cookie, { ...saved, policyVersion: null }), 403, {
      errorCode: 'SUBJECT_MISMATCH',
    });
    await expectResponse(await get(owner.cookie), 200, saved);
    assert.deepEqual(unrelatedRows(), before);

    await restart();
    await expectResponse(await get(owner.cookie), 200, saved);
    await expectResponse(await get(other.cookie), 200, otherSaved);
    const revoke = { ...saved, policyVersion: null };
    const tombstone = await expectWrite(await put(secondSession.cookie, revoke), revoke);
    await expectResponse(await put(owner.cookie, saved), 409, conflict);
    await expectResponse(await put(owner.cookie, grant), 409, conflict);
    await expectResponse(await get(owner.cookie), 200, tombstone);
    assert.deepEqual(
      observer.prepare('SELECT * FROM account_chat_consent WHERE user_id = ?').get(owner.subject),
      {
        user_id: owner.subject,
        policy_version: null,
        revision: tombstone.revision,
      },
    );
    assert.deepEqual(unrelatedRows(), before);

    await restart();
    await expectResponse(await get(owner.cookie), 200, tombstone);
    await expectResponse(await get(other.cookie), 200, otherSaved);
    await expectResponse(await put(owner.cookie, saved), 409, conflict);
    const regrant = { ...grant, revision: tombstone.revision };
    const regranted = await expectWrite(await put(owner.cookie, regrant), regrant);
    assert.notEqual(regranted.revision, saved.revision);
    await expectResponse(await put(secondSession.cookie, revoke), 409, conflict);
    const refreshed = await expectWrite(await put(owner.cookie, regranted), regranted);
    await expectResponse(await get(secondSession.cookie), 200, refreshed);
    assert.deepEqual(unrelatedRows(), before);
    const store = server.app.get(AuthStore);
    const snapshot = store.sessionForToken(owner.cookie.split('=')[1]);
    assert.ok(snapshot);
    assert.equal((await auth('logout', {}, owner.cookie)).status, 204);
    await expectResponse(await get(owner.cookie), 401, { errorCode: 'UNAUTHORIZED' });
    await expectResponse(await put(owner.cookie, refreshed), 401, { errorCode: 'UNAUTHORIZED' });
    assert.throws(() => store.getChatConsent(snapshot), ServiceUnavailableException);
    assert.throws(() => store.putChatConsent(snapshot, refreshed), ServiceUnavailableException);
    await expectResponse(await get(secondSession.cookie), 200, refreshed);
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
