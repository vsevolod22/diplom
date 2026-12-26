import assert from 'node:assert/strict';
import fs, { type FileHandle } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import { inflateLayer } from './gzip-layer-decoder.js';
import { decodePublicLayer } from './public-layer-decoder.js';
import { tar } from './public-image.test-fixtures.js';

for (const encoding of ['gzip', 'raw', 'zstd'] as const) {
  for (const failure of ['input', 'output', 'both'] as const) {
    test(`${encoding}: close both layer files in order on ${failure} close failure`, async (t) => {
      const directory = await fs.mkdtemp(join(tmpdir(), 'layer-close-'));
      const input = join(directory, 'input');
      const output = join(directory, 'output');
      const bytes = tar();
      const encoded = { gzip: gzipSync, zstd: zstdCompressSync, raw: (value: Buffer) => value };
      await fs.writeFile(input, encoded[encoding](bytes));

      const calls: string[] = [];
      const opened: FileHandle[] = [];
      const errors = { input: new Error('source close'), output: new Error('destination close') };
      const open = fs.open;
      t.after(async () => {
        t.mock.restoreAll();
        syncBuiltinESMExports();
        for (const handle of opened) {
          await handle.close();
        }

        await fs.rm(directory, { recursive: true, force: true });
      });
      t.mock.method(fs, 'open', async (...args: Parameters<typeof open>) => {
        const handle = await open(...args);
        const path = args[0];

        if (path === input || path === output) {
          const name = path === input ? 'input' : 'output';
          const close = handle.close.bind(handle);
          opened.push(handle);
          // A FileHandle read stream may re-enter close() from its own teardown.
          t.mock.method(
            handle,
            'close',
            async () => {
              calls.push(name);
              await close();
              calls.push(`${name} closed`);

              if (failure === name || failure === 'both') {
                throw errors[name];
              }
            },
            { times: 1 },
          );
        }

        return handle;
      });
      syncBuiltinESMExports();
      const budget = { bytes: 0, entries: 0, paxRecords: 0 };
      const result =
        encoding === 'gzip'
          ? inflateLayer(input, output, budget)
          : decodePublicLayer(input, output, budget, encoding);
      await assert.rejects(result, (error) => error === errors[failure === 'both' ? 'input' : failure]);
      assert.deepEqual(calls, ['input', 'input closed', 'output', 'output closed']);
      assert.ok(opened.every((handle) => handle.fd === -1));
    });
  }
}
