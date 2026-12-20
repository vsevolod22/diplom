import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { before, mock } from 'node:test';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import net from 'node:net';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import Database from 'better-sqlite3';
import { qualificationFixture, SYNTHETIC_KEY, sha } from './release-qualification-20261114.fixture.js';

before(() => {
  process.env = { TSX_DISABLE_CACHE: '1' };
  const denied = () => {
    throw Error('QUALIFICATION_REAL_NETWORK_FORBIDDEN');
  };
  mock.method(net.Socket.prototype, 'connect', denied);
  mock.method(net.Server.prototype, 'listen', denied);
  mock.method(dns, 'lookup', denied);
  mock.method(dns, 'resolve', denied);
  mock.method(dns.promises, 'lookup', denied);
  mock.method(dns.promises, 'resolve', denied);
  mock.method(globalThis, 'fetch', denied);
  syncBuiltinESMExports();
});
class Wire extends EventEmitter {
  destroyed = false;
  authorized = true;
  alpnProtocol = 'http/1.1';
  destroy() {
    this.destroyed = true;
  }
  end: (body?: string) => void = () => {};
  setTimeout() {}
  getPeerCertificate() {
    return {};
  }
}
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

// Replace only Node's remote protocol boundary: Nest routing, auth, ReportReader,
// preparation, branded provider, native CONNECT/TLS transport and four stores are real.
for (const provider of ['moduleapi', 'openai'] as const) {
  for (const mode of [
    'connect403',
    'prefetch',
    'unauthorized',
    'hostname',
    'alpn',
    'http429',
    'valid',
  ] as const) {
    test(
      `qualification: ${provider} API -> native transport -> fake wire ${mode}; durable unsent/UNKNOWN/settled distinction`,
      { timeout: 15000 },
      async (t) => {
        const f = await qualificationFixture(provider, { nativeTransport: true });
        const host = provider === 'moduleapi' ? 'moduleapi.pro' : 'api.openai.com';
        const gateway = provider === 'moduleapi' ? 'moduleapi-egress' : 'openai-egress';
        let connects = 0,
          tlsCalls = 0,
          posts = 0,
          sentBody: string | undefined;
        let connectOptions: http.RequestOptions | undefined,
          tlsOptions: tls.ConnectionOptions | undefined,
          postOptions: https.RequestOptions | undefined;
        let wireAssertion: unknown;
        const resources: Wire[] = [];
        const wire = () => {
          const value = new Wire();
          resources.push(value);

          return value;
        };
        t.mock.method(http, 'request', (options: http.RequestOptions) => {
          connects++;
          connectOptions = options;
          const request = wire();
          request.end = () =>
            queueMicrotask(() =>
              request.emit(
                'connect',
                { statusCode: mode === 'connect403' ? 403 : 200 },
                wire(),
                mode === 'prefetch' ? Buffer.from('SYNTHETIC_PRIVATE') : Buffer.alloc(0),
              ),
            );

          return request;
        });
        t.mock.method(tls, 'connect', (options: tls.ConnectionOptions) => {
          tlsCalls++;
          tlsOptions = options;
          const secure = wire();
          secure.authorized = mode !== 'unauthorized';
          secure.alpnProtocol = mode === 'alpn' ? 'h2' : 'http/1.1';
          queueMicrotask(() => secure.emit('secureConnect'));

          return secure;
        });
        t.mock.method(tls, 'checkServerIdentity', () =>
          mode === 'hostname' ? Error('SYNTHETIC_PRIVATE hostname mismatch') : undefined,
        );
        t.mock.method(https, 'request', (options: https.RequestOptions, callback: (reply: Wire) => void) => {
          posts++;
          postOptions = options;
          const request = wire();
          request.end = (body) => {
            sentBody = body;
            try {
              assert.equal(f.rows().at(-1)!.state, 'dispatched');
              assert.equal(f.rows().at(-1)!.request_hash, sha(body!));
            } catch (error) {
              wireAssertion = error;
              throw error;
            }
            const reply = Object.assign(wire(), {
              statusCode: mode === 'http429' ? 429 : 200,
              headers: { 'content-type': 'application/json' },
              complete: true,
            });
            callback(reply);
            queueMicrotask(() => {
              if (mode === 'http429') {
                reply.emit('data', Buffer.from('SYNTHETIC_PRIVATE remote body'));
                reply.emit('end');

                return;
              }

              const context = JSON.parse(JSON.parse(body!).messages[1].content),
                report = context.report ?? context;
              const content = {
                scanId: report.scanId,
                digest: report.digest,
                platform: report.platform,
                reportVersion: report.reportVersion,
                hypotheses: [
                  {
                    text: 'Сканер сообщил о находке; требуется проверка.',
                    citations: [report.findings[0].findingId],
                  },
                ],
              };
              reply.emit(
                'data',
                Buffer.from(
                  JSON.stringify({
                    model: JSON.parse(body!).model,
                    service_tier: 'default',
                    usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
                    choices: [
                      {
                        finish_reason: 'stop',
                        message: { role: 'assistant', content: JSON.stringify(content) },
                      },
                    ],
                  }),
                ),
              );
              reply.emit('end');
            });
          };

          return request;
        });
        syncBuiltinESMExports();
        try {
          const response = await f.post('summary', f.summaryBody());
          await tick();
          assert.equal(wireAssertion, undefined);
          assert.equal(connects, 1);
          assert.deepEqual(connectOptions, {
            hostname: gateway,
            port: 8080,
            method: 'CONNECT',
            path: `${host}:443`,
            headers: { host: `${host}:443` },
            agent: false,
            maxHeaderSize: 8192,
          });
          assert.equal(f.counters.fallbacks, 0);
          assert.equal(f.app.getHttpServer().listening, false);
          assert(!response.text.includes(SYNTHETIC_KEY));
          assert.doesNotMatch(response.text, /SYNTHETIC_PRIVATE|Bearer|sqlite/);
          const unsent = !['valid', 'http429'].includes(mode),
            row = f.rows()[0];
          assert.equal(f.rows().length, 1);
          assert.equal(posts, unsent ? 0 : 1);
          assert.equal(row.state, unsent ? 'released' : mode === 'valid' ? 'settled' : 'dispatched');
          assert.equal(row.cost, unsent ? 0 : mode === 'valid' ? 40 : row.reserve_cost);
          assert.equal(tlsCalls, ['connect403', 'prefetch'].includes(mode) ? 0 : 1);

          if (tlsOptions) {
            assert.equal(tlsOptions.servername, host);
            assert.equal(tlsOptions.rejectUnauthorized, true);
            assert.equal(tlsOptions.minVersion, 'TLSv1.2');
            assert.deepEqual(tlsOptions.ALPNProtocols, ['http/1.1']);
          }

          if (postOptions) {
            assert.equal(postOptions.hostname, host);
            assert.equal(postOptions.method, 'POST');
            assert.equal(postOptions.port, 443);
            assert.equal(postOptions.path, '/v1/chat/completions');
            assert.equal(
              (postOptions.headers as Record<string, string>).authorization,
              `Bearer ${SYNTHETIC_KEY}`,
            );
            assert(sentBody);
            assert(!sentBody.includes(SYNTHETIC_KEY));
          }

          if (mode === 'valid') {
            assert.equal(response.status, 200, response.text);
          } else {
            assert.equal(response.status, 502, response.text);
            assert.equal(response.json().errorCode, 'LLM_PROVIDER_UNAVAILABLE');
            const db = new Database(f.historyPath, { readonly: true, fileMustExist: true });
            try {
              assert.equal(
                (db.prepare('SELECT count(*) n FROM llm_summary').get() as { n: number }).n,
                unsent ? 0 : 1,
              );
            } finally {
              db.close();
            }
          }

          assert(resources.every((resource) => resource.destroyed));
          const before = f.logical();
          await f.restart();
          const saved = await f.get('summary');
          assert.equal(saved.status, mode === 'valid' ? 200 : 404, saved.text);
          assert.deepEqual(f.logical(), before);
          assert.equal(posts, unsent ? 0 : 1);
          assert.equal(connects, 1);
          t.diagnostic(
            JSON.stringify({
              provider,
              mode,
              actualApi: true,
              nativeTransport: true,
              stores: 4,
              connects,
              tlsCalls,
              authenticatedPosts: posts,
              attempt: row.state,
              costMicros: row.cost,
              sockets: 0,
              restartPassive: true,
            }),
          );
        } finally {
          await f.close();
          t.mock.restoreAll();
          syncBuiltinESMExports();
        }
      },
    );
  }
}
