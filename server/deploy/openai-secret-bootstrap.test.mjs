import assert from 'node:assert/strict';
import test from 'node:test';
import { constants } from 'node:fs';
import {
  readSecretFile,
  parseSecretPayload,
  failureCode,
  MAX_SECRET_BYTES,
} from './openai-secret-bootstrap.mjs';

const key = 'synthetic_not_a_real_key_123456';
const payload = Buffer.from('OPENAI_ENABLED=false\nOPENAI_API_KEY=' + key + '\n');
const metadata = (directory, patch = {}) => ({
  mode: directory ? 0o40700 : 0o100400,
  uid: 65532,
  gid: 65532,
  nlink: 1,
  size: directory ? 0 : payload.length,
  dev: 1,
  ino: directory ? 2 : 3,
  mtimeMs: 1,
  ctimeMs: 1,
  isDirectory: () => directory,
  isFile: () => !directory,
  ...patch,
});
function fixture(patch = {}) {
  const paths = [],
    closed = [];
  let offset = 0,
    reads = 0,
    buffer;

  return {
    paths,
    closed,
    get buffer() {
      return buffer;
    },
    constants,
    openSync(path, flags) {
      paths.push([path, flags]);

      if (patch.openError) {
        throw Error(key);
      }

      return paths.length;
    },
    fstatSync(fd) {
      if (fd === 1) {
        return metadata(true, { uid: 0, mode: 0o40755, ...patch.run });
      }

      if (fd === 2) {
        return metadata(true, patch.directory);
      }

      reads++;

      return metadata(false, reads > 1 ? { ...patch.file, ...patch.after } : patch.file);
    },
    readSync(_fd, target, start, length) {
      buffer = target;
      const count = Math.min(7, length, payload.length - offset);
      payload.copy(target, start, offset, offset + count);
      offset += count;

      return count;
    },
    closeSync(fd) {
      closed.push(fd);
    },
  };
}

test('bootstrap reads only fixed FD-anchored nofollow paths, handles partial reads and wipes buffers', () => {
  const io = fixture();
  assert.equal(readSecretFile(io), key);
  assert.deepEqual(
    io.paths.map(([path]) => path),
    ['/run', '/proc/self/fd/1/openai-secrets', '/proc/self/fd/2/server.env'],
  );
  assert.ok(io.paths.every(([, flags]) => flags & constants.O_NOFOLLOW));
  assert.ok(io.paths[2][1] & constants.O_NONBLOCK);
  assert.deepEqual(io.closed, [3, 2, 1]);
  assert.ok(io.buffer.every((byte) => byte === 0));
});
for (const [name, patch] of Object.entries({
  'unsafe run': { run: { mode: 0o40777 } },
  'wrong owner': { directory: { uid: 0 } },
  'wrong directory mode': { directory: { mode: 0o40755 } },
  'writable file': { file: { mode: 0o100600 } },
  hardlink: { file: { nlink: 2 } },
  oversize: { file: { size: MAX_SECRET_BYTES + 1 } },
  'metadata race': { after: { ino: 99 } },
  'symlink/open failure': { openError: true },
})) {
  test(`bootstrap refuses ${name} without sensitive diagnostics`, () => {
    const io = fixture(patch);
    assert.throws(
      () => readSecretFile(io),
      (error) => {
        assert.ok(['E_METADATA', 'E_READ'].includes(failureCode(error)));
        assert.ok(!String(error).includes(key));

        return true;
      },
    );

    if (io.buffer) {
      assert.ok(io.buffer.every((byte) => byte === 0));
    }
  });
}

test('strict secret payload rejects dotenv syntax, activation, duplicate/extra assignments and out-of-bounds keys', () => {
  assert.equal(parseSecretPayload(payload), key);
  for (const text of [
    payload.toString().replace('false', 'true'),
    payload.toString().replaceAll('\n', '\r\n'),
    payload.toString() + 'EXTRA=1\n',
    payload.toString() + 'OPENAI_API_KEY=' + key + '\n',
    'OPENAI_ENABLED=false\nOPENAI_API_KEY="' + key + '"\n',
    ...[15, 513].map((length) => 'OPENAI_ENABLED=false\nOPENAI_API_KEY=' + 'x'.repeat(length) + '\n'),
  ]) {
    assert.throws(
      () => parseSecretPayload(Buffer.from(text)),
      (error) => failureCode(error) === 'E_PAYLOAD',
    );
  }
  assert.equal(failureCode(Error(key)), 'E_RUNTIME');
});
