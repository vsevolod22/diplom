import assert from 'node:assert/strict';
import test, { before, after, mock } from 'node:test';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import net from 'node:net';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeOpenAiTransport } from '../openai-transport.js';
import { makeModuleApiTransport } from '../moduleapi-transport.js';
import { OPENAI_ENDPOINT } from '../openai-policy.js';
import { MODULEAPI_ENDPOINT } from '../moduleapi-policy.js';
import { diagnostic, diagnosticHeaders } from '../provider-diagnostic.js';
import { makeOpenAiPolicy, syntheticOpenAiKey } from './openai-core.fixture.js';
import { moduleApiBackendConfiguration, moduleApiBackendKey } from './moduleapi-backend.fixture.js';

let ambient: NodeJS.ProcessEnv;
before(() => {
  ambient = process.env;
  process.env = {};
  const denied = () => {
    throw Error('release-final forbids real sockets/DNS/fetch');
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
after(() => {
  process.env = ambient;
});
class Wire extends EventEmitter {
  destroyed = false;
  authorized = true;
  alpnProtocol = 'http/1.1';
  destroy() {
    this.destroyed = true;
  }
  end() {}
  setTimeout() {}
  getPeerCertificate() {
    return {};
  }
}
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

for (const name of ['OpenAI', 'ModuleAPI'] as const) {
  test(
    `release-final: ${name} fixed CONNECT/TLS transport is fail-closed before credential HTTP`,
    { timeout: 10000 },
    async (t) => {
      const host = name === 'OpenAI' ? 'api.openai.com' : 'moduleapi.pro';
      const gateway = name === 'OpenAI' ? 'openai-egress' : 'moduleapi-egress';
      const key = name === 'OpenAI' ? syntheticOpenAiKey : moduleApiBackendKey;
      const exercise = async <Endpoint extends string>(
        endpoint: Endpoint,
        transport: {
          sendGuarded(
            endpoint: Endpoint,
            init: RequestInit,
            guard: (send: () => undefined) => void,
          ): Promise<Response>;
        },
      ) => {
        let tunnel!: Wire,
          secure!: Wire,
          reply!: Wire & { statusCode: number; headers: Record<string, string>; complete: boolean };
        let connects = 0,
          posts = 0,
          guards = 0,
          mismatch = false;
        t.mock.method(http, 'request', (options: http.RequestOptions) => {
          connects++;
          assert.deepEqual(options, {
            hostname: gateway,
            port: 8080,
            method: 'CONNECT',
            path: `${host}:443`,
            headers: { host: `${host}:443` },
            agent: false,
            maxHeaderSize: 8192,
          });

          return (tunnel = new Wire());
        });
        t.mock.method(tls, 'connect', (options: tls.ConnectionOptions) => {
          assert.equal(options.servername, host);
          assert.equal(options.rejectUnauthorized, true);
          assert.equal(options.minVersion, 'TLSv1.2');
          assert.deepEqual(options.ALPNProtocols, ['http/1.1']);

          return (secure = new Wire());
        });
        t.mock.method(tls, 'checkServerIdentity', () => (mismatch ? Error('synthetic mismatch') : undefined));
        t.mock.method(
          https,
          'request',
          (options: https.RequestOptions, callback: (r: typeof reply) => void) => {
            posts++;
            assert.equal(options.hostname, host);
            assert.equal(options.path, '/v1/chat/completions');
            assert.equal(options.method, 'POST');
            assert.equal(options.port, 443);
            assert.equal((options.headers as Record<string, string>).authorization, `Bearer ${key}`);
            assert.equal((options.agent as https.Agent).createConnection({}), secure);
            assert.throws(() => (options.agent as https.Agent).createConnection({}));
            reply = Object.assign(new Wire(), {
              statusCode: 200,
              headers: { 'content-type': 'application/json' },
              complete: true,
            });
            const request = new Wire();
            request.end = () => callback(reply);

            return request;
          },
        );
        syncBuiltinESMExports();
        const init = (signal = new AbortController().signal): RequestInit => ({
          method: 'POST',
          redirect: 'error',
          body: '{}',
          signal,
          headers: {
            authorization: `Bearer ${key}`,
            accept: 'application/json',
            'content-type': 'application/json',
          },
        });
        const guard = (send: () => void) => {
          guards++;
          send();
        };
        const connect = () => tunnel.emit('connect', { statusCode: 200 }, new Wire(), Buffer.alloc(0));
        const reject = async (p: Promise<Response>, phase?: string) => {
          await assert.rejects(p, (error) => {
            if (phase) {
              assert.equal(diagnostic(error)?.phase, phase);
            }

            assert.doesNotMatch(
              JSON.stringify(diagnosticHeaders(error)),
              /Bearer|synthetic_|PRIVATE|location/,
            );
            assert.ok(!String(error).includes(key));

            return true;
          });
          await tick();
        };
        try {
          await t.test(
            'arbitrary endpoint/header/redirect/pre-abort has no CONNECT and no HTTP',
            async () => {
              const before = connects;
              for (const url of [
                endpoint + '?x=1',
                endpoint + '/',
                'http://' + host + '/v1/chat/completions',
                'https://foreign.invalid/v1/chat/completions',
              ]) {
                await reject(transport.sendGuarded(url as Endpoint, init(), guard), 'request');
              }
              for (const patch of [
                { redirect: 'follow' },
                { method: 'GET' },
                { body: 'x'.repeat(65537) },
                { headers: { ...Object.fromEntries(new Headers(init().headers)), cookie: 'forbidden' } },
              ]) {
                await reject(
                  transport.sendGuarded(endpoint, { ...init(), ...patch } as RequestInit, guard),
                  'request',
                );
              }
              const abort = new AbortController();
              abort.abort();
              await reject(transport.sendGuarded(endpoint, init(abort.signal), guard));
              assert.equal(connects, before);
              assert.equal(posts, 0);
              assert.equal(guards, 0);
            },
          );
          for (const reason of ['unauthorized', 'hostname', 'alpn'] as const) {
            await t.test(`TLS ${reason} refuses credential send`, async () => {
              const before = posts;
              const p = transport.sendGuarded(endpoint, init(), guard);
              connect();

              if (reason === 'unauthorized') {
                secure.authorized = false;
              }

              if (reason === 'alpn') {
                secure.alpnProtocol = 'h2';
              }

              mismatch = reason === 'hostname';
              secure.emit('secureConnect');
              await reject(p, 'tls');
              mismatch = false;
              assert.equal(posts, before);
              assert.equal(guards, 0);
            });
          }
          await t.test('rejected final guard never sends; leaked callback is unusable', async () => {
            let late!: () => void;
            const before = posts,
              p = transport.sendGuarded(endpoint, init(), (send) => {
                late = send;
              });
            connect();
            secure.emit('secureConnect');
            await reject(p, 'dispatch_guard');
            assert.throws(late);
            assert.equal(posts, before);
          });
          for (const mode of ['success', 'redirect', 'oversize', 'truncated'] as const) {
            await t.test(`single send ${mode}; no retry/fallback`, async () => {
              const before = posts,
                p = transport.sendGuarded(endpoint, init(), guard);
              connect();
              assert.equal(posts, before);
              secure.emit('secureConnect');
              assert.equal(posts, before + 1);

              if (mode === 'redirect') {
                reply.statusCode = 302;
              }

              // Headers are inspected in request.end(), so test body framing/limit after callback.
              if (mode === 'success') {
                reply.emit('data', Buffer.from('{}'));
                reply.emit('end');
                assert.equal(await (await p).text(), '{}');
                await tick();
              } else if (mode === 'redirect') {
                reply.emit('error', Error('synthetic redirect-boundary'));
                await reject(p);
              } else if (mode === 'oversize') {
                reply.emit('data', Buffer.alloc(8193));
                await reject(p, 'body');
              } else {
                reply.complete = false;
                reply.emit('end');
                await reject(p, 'body');
              }

              assert.equal(posts, before + 1);
              assert.ok(secure.destroyed);
            });
          }
          await t.test('pending abort and occupied local capacity have zero extra send', async () => {
            const abort = new AbortController(),
              before = posts;
            const p = transport.sendGuarded(endpoint, init(abort.signal), guard);
            await reject(transport.sendGuarded(endpoint, init(), guard), 'connect');
            abort.abort();
            await reject(p);
            assert.equal(posts, before);
          });
          await t.test('CONNECT refusal and prefetched bytes never reach TLS/credential HTTP', async () => {
            const before = posts;
            for (const [statusCode, head] of [
              [403, Buffer.alloc(0)],
              [200, Buffer.from('early')],
            ] as const) {
              const p = transport.sendGuarded(endpoint, init(), guard);
              tunnel.emit('connect', { statusCode }, new Wire(), head);
              await reject(p, 'connect');
            }
            assert.equal(posts, before);
          });
        } finally {
          t.mock.restoreAll();
          syncBuiltinESMExports();
        }
      };

      if (name === 'OpenAI') {
        await exercise(
          OPENAI_ENDPOINT,
          makeOpenAiTransport(makeOpenAiPolicy({ timeoutMs: 100, responseBytes: 8 }), 1),
        );
      } else {
        await exercise(MODULEAPI_ENDPOINT, makeModuleApiTransport(moduleApiBackendConfiguration().policy, 1));
      }
    },
  );
}

test('release-final: Python gateways reject mixed/private DNS and malformed CONNECT; numeric dial/byte cap/no fallback (no sockets)', (t) => {
  const script = String.raw`
import sys, socket, importlib.util, types
from pathlib import Path
from unittest.mock import Mock, patch
if sys.version_info < (3, 10):
    raise RuntimeError('Gateway source requires Python >=3.10 (PEP604); install a supported python3 on the explicit test PATH; no source rewriting/skip')
print('gateway-python=' + sys.version.split()[0])
# Install denial BEFORE module imports, including default-bound lookup callbacks.
def denied(*a, **k): raise AssertionError('real network forbidden')
socket.getaddrinfo = denied
socket.socket = denied
socket.create_connection = denied
root = Path(sys.argv[1])
def load(name):
    spec = importlib.util.spec_from_file_location('release_final_' + name, root / (name + '.py'))
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value

def answer(ip):
    v6 = ':' in ip
    return (socket.AF_INET6 if v6 else socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, '', (ip,443,0,0) if v6 else (ip,443))
checks = 0
for name, host in [('openai','api.openai.com'),('moduleapi','moduleapi.pro')]:
    g = load(name)
    public = [answer('8.8.8.8'), answer('2606:4700:4700::1111')]
    assert g.public_answers(host, lookup=lambda *a, **k: public) == public; checks += 1
    for ip in ['127.0.0.1','10.0.0.1','169.254.169.254','::1','fc00::1','fe80::1','::ffff:8.8.8.8','2002:0808:0808::1','ff0e::1','0.0.0.0']:
        try: g.public_answers(host, lookup=lambda *a, **k: [public[0], answer(ip)])
        except (ValueError,OSError): checks += 1
        else: raise AssertionError('mixed/private DNS admitted')
    header = ('CONNECT '+host+':443 HTTP/1.1\r\nHost: '+host+':443\r\n\r\n').encode()
    for bad in [header+b'early',header.replace(b'CONNECT',b'GET'),header.replace(b':443',b':0443'),header.replace(host.encode(),b'foreign.invalid'),header.replace(b'\r\n\r\n',b'\r\nAuthorization: Bearer synthetic\r\n\r\n'),b'x'*8193]:
        client = Mock(); client.recv.side_effect = [bad,b'']
        with patch.object(g,'resolve') as resolve, patch.object(g.socket,'socket') as dial:
            g.Handler(client,('synthetic',0),Mock()); resolve.assert_not_called(); dial.assert_not_called()
        assert client.sendall.call_args.args[0].startswith(b'HTTP/1.1 403'); checks += 1
    for chunk in [b'ok', b'x'*(g.MAX_BYTES+1)]:
        client=Mock(); client.recv.side_effect=[header,chunk]
        upstream=Mock(); selector=Mock()
        selector.select.side_effect=[[(types.SimpleNamespace(fileobj=client,data=upstream),1)],[]]
        with patch.object(g,'resolve',return_value=[answer('8.8.8.8')]), patch.object(g.socket,'socket',return_value=upstream), patch.object(g.selectors,'DefaultSelector') as factory:
            factory.return_value.__enter__.return_value=selector; g.Handler(client,('synthetic',0),Mock())
        upstream.connect.assert_called_once_with(('8.8.8.8',443)); upstream.close.assert_called_once()
        if chunk == b'ok': upstream.sendall.assert_called_once_with(b'ok')
        else: upstream.sendall.assert_not_called()
        checks += 1
    client=Mock(); client.recv.return_value=header
    upstream=Mock(); upstream.connect.side_effect=TimeoutError('synthetic sensitive failure')
    with patch.object(g,'resolve',return_value=public), patch.object(g.socket,'socket',return_value=upstream) as dial:
        g.Handler(client,('synthetic',0),Mock()); dial.assert_called_once()
    upstream.close.assert_called_once(); assert b'sensitive' not in client.sendall.call_args.args[0]; checks += 1
router=load('openrouter')
for host in ['api.openai.com','moduleapi.pro','registry-1.docker.io']:
    try: router.Policy(hosts=router.OPENROUTER_POLICY.hosts); __import__('proxy').authority(host+':443',router.OPENROUTER_POLICY)
    except ValueError: checks += 1
    else: raise AssertionError('OpenRouter gateway host widened')
assert checks == 43, checks
print('gateway-offline-checks=43; sockets=0; dns=0')
`;
  const result = execFileSync(
    'python3',
    ['-I', '-B', '-c', script, fileURLToPath(new URL('../../../../deploy/gateway/', import.meta.url))],
    {
      env: { PATH: '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin' },
      timeout: 10000,
      encoding: 'utf8',
      maxBuffer: 65536,
    },
  );
  assert.match(result, /gateway-offline-checks=43; sockets=0; dns=0/);
  t.diagnostic(result.trim());
});
