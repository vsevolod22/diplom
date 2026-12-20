import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { HttpException } from '@nestjs/common';
import { OPENAI_KEY_FILE, readOpenAiKeyFile } from '../openai-key-file.js';
import { syntheticOpenAiKey } from './openai-core.fixture.js';

// Every filesystem operation is intercepted. Never open/read a real secret path,
// create a file/link/FIFO, change UID, or use a user credential in these tests.
function filesystem(
  t: TestContext,
  content = syntheticOpenAiKey + '\n',
  options: {
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    openError?: boolean;
    readError?: boolean;
    closeError?: boolean;
  } = {},
) {
  const data = Buffer.from(content),
    uid = process.getuid!();
  const initial = {
    dev: 1,
    ino: 2,
    nlink: 1,
    mode: 0o100400,
    uid,
    size: data.length,
    mtimeMs: 100,
    ctimeMs: 100,
    isFile: () => true,
    ...options.before,
  };
  let position = 0,
    stats = 0,
    opens = 0,
    reads = 0,
    closes = 0,
    buffer: Buffer | undefined;
  const open = t.mock.method(fs, 'openSync', ((path: fs.PathLike, flags: number) => {
    opens++;
    assert.equal(path, '/run/openai-secrets/public_openai_key');
    assert.equal(path, OPENAI_KEY_FILE);
    assert.equal(flags, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);

    if (options.openError) {
      throw Object.assign(new Error('synthetic filesystem refusal'), { code: 'ELOOP' });
    }

    position = 0;
    stats = 0;

    return 9876;
  }) as typeof fs.openSync);
  t.mock.method(fs, 'fstatSync', ((fd: number) => {
    assert.equal(fd, 9876);
    stats++;

    return (stats === 1 ? initial : { ...initial, ...options.after }) as unknown as fs.Stats;
  }) as typeof fs.fstatSync);
  t.mock.method(fs, 'readSync', ((fd: number, target: Buffer, offset: number, length: number, at: null) => {
    reads++;
    assert.equal(fd, 9876);
    assert.equal(at, null);
    buffer = target;

    if (options.readError) {
      throw new Error('synthetic read refusal');
    }

    const count = Math.min(length, 7, data.length - position);
    data.copy(target, offset, position, position + count);
    position += count;

    return count;
  }) as typeof fs.readSync);
  t.mock.method(fs, 'closeSync', (fd: number) => {
    assert.equal(fd, 9876);
    closes++;

    if (options.closeError) {
      throw new Error('synthetic close refusal');
    }
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });

  return { open, opens: () => opens, reads: () => reads, closes: () => closes, buffer: () => buffer };
}

const refused = (action: () => unknown) =>
  assert.throws(action, (error) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), 503);
    assert.deepEqual(error.getResponse(), { errorCode: 'LLM_CONFIGURATION_UNAVAILABLE' });
    assert.doesNotMatch(
      JSON.stringify(error.getResponse()),
      /synthetic|ELOOP|openai-secrets|public_openai_key/,
    );

    return true;
  });

test('OpenAI key reader uses only its new fixed path, no fallback/cache, bounded partial reads and zeroes buffers', (t) => {
  const f = filesystem(t);
  assert.equal(readOpenAiKeyFile(), syntheticOpenAiKey);
  assert.equal(readOpenAiKeyFile(), syntheticOpenAiKey);
  // Both calls reopen and perform bounded reads, rather than returning a cached credential.
  assert.equal(f.opens(), 2);
  assert.equal(f.closes(), 2);
  assert.ok(f.buffer()?.every((byte) => byte === 0));
});

for (const mode of [0o100400, 0o100600]) {
  test(`safe synthetic mode ${mode.toString(8)} and exact16/512 ASCII key newline format`, (t) => {
    const f = filesystem(t, 'a'.repeat(mode === 0o100400 ? 16 : 512) + '\n', { before: { mode } });
    assert.equal(readOpenAiKeyFile(), 'a'.repeat(mode === 0o100400 ? 16 : 512));
    assert.equal(f.closes(), 1);
    assert.ok(f.buffer()?.every((byte) => byte === 0));
  });
}
for (const [name, before] of [
  ['FIFO/directory/device', { isFile: () => false }],
  ['hardlink', { nlink: 2 }],
  ['world-readable', { mode: 0o100444 }],
  ['group-readable', { mode: 0o100640 }],
  ['wrong UID', { uid: process.getuid!() + 1 }],
  ['empty', { size: 0 }],
  ['oversized', { size: 514 }],
] as const) {
  test(`key metadata rejects ${name} before bytes are read`, (t) => {
    const f = filesystem(t, undefined, { before });
    refused(readOpenAiKeyFile);
    assert.equal(f.reads(), 0);
    assert.equal(f.closes(), 1);
  });
}

test('symlink refusal is O_NOFOLLOW/no fallback; FIFO cannot block because O_NONBLOCK is mandatory', (t) => {
  const f = filesystem(t, undefined, { openError: true });
  refused(readOpenAiKeyFile);
  assert.equal(f.opens(), 1);
  assert.equal(f.closes(), 0);
  assert.equal(f.reads(), 0);
});
for (const [field, value] of [
  ['dev', 3],
  ['ino', 3],
  ['size', 18],
  ['mode', 0o100600],
  ['uid', process.getuid!() + 1],
  ['nlink', 2],
  ['mtimeMs', 101],
  ['ctimeMs', 101],
] as const) {
  test(`opened-FD race in ${field} fails closed without echoing filesystem details`, (t) => {
    const f = filesystem(t, undefined, { after: { [field]: value } });
    refused(readOpenAiKeyFile);
    assert.equal(f.closes(), 1);
    assert.ok(f.buffer()?.every((byte) => byte === 0));
  });
}
for (const content of [
  syntheticOpenAiKey,
  syntheticOpenAiKey + '\r\n',
  syntheticOpenAiKey + '\n\n',
  ' ' + syntheticOpenAiKey + '\n',
  syntheticOpenAiKey + ' \n',
  'a'.repeat(15) + '\n',
  'a'.repeat(513) + '\n',
  'synthetic.key.with.dots\n',
  'ключ-not-a-key-12345\n',
]) {
  test('key format is exactly bounded ASCII token plus one newline, never trim/repair', (t) => {
    const f = filesystem(t, content);
    refused(readOpenAiKeyFile);
    assert.equal(f.closes(), 1);

    if (f.buffer()) {
      assert.ok(f.buffer()!.every((byte) => byte === 0));
    }
  });
}

test('byte count different from safe pre-read stat refuses even if the post-read stat did not change', (t) => {
  const f = filesystem(t, undefined, { before: { size: 17 } });
  refused(readOpenAiKeyFile);
  assert.equal(f.closes(), 1);
  assert.ok(f.buffer()?.every((byte) => byte === 0));
});

test('read faults close FD and zero the temporary buffer', (t) => {
  const f = filesystem(t, undefined, { readError: true });
  refused(readOpenAiKeyFile);
  assert.equal(f.closes(), 1);
  assert.ok(f.buffer()?.every((byte) => byte === 0));
});
