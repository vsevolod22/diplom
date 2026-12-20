import assert from 'node:assert/strict';
import { lstatSync, realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import dns from 'node:dns';
import type { TestContext } from 'node:test';

// Deny TCP, DNS, fetch and every pre-existing external socket. Only this test process's
// private .f-/.rf- fixtures under broker may listen/connect. No daemon discovery.
export function offlineUnixOnly(t: TestContext) {
  const brokerRoot = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
  const allowed = (args: unknown[]) => {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const path =
      typeof first === 'string'
        ? first
        : first && typeof first === 'object' && 'path' in first
          ? first.path
          : undefined;
    assert.equal(typeof path, 'string', 'release-final forbids TCP/non-path sockets');
    const socket = path as string;
    const root = dirname(socket);
    assert.match(root.slice(brokerRoot.length), /^\/\.(?:f|rf)-[A-Za-z0-9]+$/);
    assert.equal(dirname(root), brokerRoot);
    assert.equal(realpathSync(root), root);
    const stat = lstatSync(root);
    assert.equal(stat.mode & 0o777, 0o700);
    assert.equal(stat.uid, process.getuid?.());
    assert.match(socket.slice(root.length), /^\/[abesi]$/);
  };
  const connect = net.Socket.prototype.connect;
  const listen = net.Server.prototype.listen;
  t.mock.method(net.Socket.prototype, 'connect', function (this: net.Socket, ...args: unknown[]) {
    allowed(args);

    return Reflect.apply(connect, this, args);
  });
  t.mock.method(net.Server.prototype, 'listen', function (this: net.Server, ...args: unknown[]) {
    allowed(args);

    return Reflect.apply(listen, this, args);
  });
  const denied = () => {
    throw new Error('release-final forbids DNS/fetch');
  };
  t.mock.method(dns, 'lookup', denied);
  t.mock.method(dns, 'resolve', denied);
  t.mock.method(dns.promises, 'lookup', denied);
  t.mock.method(dns.promises, 'resolve', denied);
  t.mock.method(globalThis, 'fetch', denied);
}
