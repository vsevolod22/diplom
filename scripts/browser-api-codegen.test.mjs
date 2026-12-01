import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const route = '/api/v1/browser/scans';
const schema = {
  openapi: '3.0.3',
  info: { title: 'Codegen test', version: '1' },
  paths: {
    [route]: {
      get: {
        operationId: 'listBrowserScans',
        responses: { 200: { $ref: '#/components/responses/Page' } },
      },
    },
  },
  components: {
    responses: { Page: { description: 'Scan page' } },
  },
};

const config = `
import { existsSync } from 'node:fs';
import { pluginOas } from '@kubb/plugin-oas';
import { pluginTs } from '@kubb/plugin-ts';
if (process.env.BROWSER_CODEGEN_TEST_MARKER || existsSync('.env')) throw new Error('Inherited environment');
export default {
  root: '.',
  input: { path: './contracts/browser/openapi.json' },
  output: { path: './src/shared/api/generated/browser', clean: true, format: false },
  plugins: [pluginOas({ validate: true }), pluginTs({ output: { path: 'types' } })],
};
`;

function fixture(t) {
  const scratch = mkdtempSync(join(tmpdir(), 'browser-codegen-test-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const repo = join(scratch, 'repo');
  const temp = join(scratch, 'tmp');
  mkdirSync(temp);
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  mkdirSync(join(repo, 'contracts/browser'), { recursive: true });
  copyFileSync(
    new URL('./browser-api-codegen.mjs', import.meta.url),
    join(repo, 'scripts/browser-api-codegen.mjs'),
  );
  symlinkSync(
    fileURLToPath(new URL('../node_modules', import.meta.url)),
    join(repo, 'node_modules'),
    'junction',
  );
  writeFileSync(join(repo, '.env'), 'BROWSER_CODEGEN_TEST_MARKER=synthetic\n');
  const setConfig = (text) => writeFileSync(join(repo, 'kubb.config.ts'), text);
  const setSchema = (value) =>
    writeFileSync(join(repo, 'contracts/browser/openapi.json'), JSON.stringify(value));
  setConfig(config);
  setSchema(schema);
  return {
    output: join(repo, 'src/shared/api/generated/browser'),
    setConfig,
    setSchema,
    run(mode, path = process.env.PATH) {
      const result = spawnSync(process.execPath, [join(repo, 'scripts/browser-api-codegen.mjs'), mode], {
        cwd: repo,
        env: { PATH: path, TMPDIR: temp, BROWSER_CODEGEN_TEST_MARKER: 'synthetic' },
        encoding: 'utf8',
        timeout: 30_000,
      });
      assert.ifError(result.error);
      assert.deepEqual(readdirSync(temp), [], 'temporary checkouts should be removed');
      return result;
    },
  };
}

function ok(result) {
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

function fails(result, ...messages) {
  assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
  for (const message of messages) assert.match(`${result.stdout}\n${result.stderr}`, message);
}

test('rejects non-pilot operations and external sources before invoking pnpm', (t) => {
  const repo = fixture(t);
  const get = schema.paths[route].get;
  const withoutPnpm = '';
  repo.setSchema({ ...schema, openapi: '3.1.0' });
  fails(repo.run('check', withoutPnpm), /expected an OpenAPI 3\.0\.3 document/);
  repo.setSchema({ ...schema, paths: { [route]: { get, post: get } } });
  fails(repo.run('check', withoutPnpm), /expected only GET.*listBrowserScans/);
  repo.setSchema({ ...schema, components: { responses: { Page: { $ref: 'other.json#/Page' } } } });
  fails(repo.run('generate', withoutPnpm), /\/components\/responses\/Page\/\$ref: only same-document/);
  repo.setSchema({ ...schema, components: { examples: { page: { externalValue: 'file:///other.json' } } } });
  fails(repo.run('check', withoutPnpm), /externalValue is not allowed/);
  repo.setSchema({ ...schema, paths: { [route]: { get: { operationId: 'listBrowserScans' } } } });
  fails(repo.run('check', withoutPnpm), /OpenAPI schema validation failed/, /required property 'responses'/);
});

test('detects missing, changed and extra files without writing; generate replaces the tree', (t) => {
  const repo = fixture(t);
  ok(repo.run('generate'));
  ok(repo.run('check'));

  const barrel = join(repo.output, 'index.ts');
  const expectedBarrel = readFileSync(barrel);
  const typeBarrel = join(repo.output, 'types/index.ts');
  const extra = join(repo.output, '.untracked');
  const sibling = join(repo.output, '../keep.txt');
  appendFileSync(barrel, '\n// changed\n');
  const changedBarrel = readFileSync(barrel);
  rmSync(typeBarrel);
  writeFileSync(extra, 'extra');
  writeFileSync(sibling, 'untouched');

  fails(
    repo.run('check'),
    /changed: .*\/index\.ts/,
    /missing: .*\/types\/index\.ts/,
    /extra: .*\/\.untracked/,
  );
  assert.deepEqual(readFileSync(barrel), changedBarrel);
  assert.equal(readFileSync(extra, 'utf8'), 'extra');
  assert.throws(() => readFileSync(typeBarrel), { code: 'ENOENT' });

  repo.setConfig(config.replace('./contracts/browser/openapi.json', './elsewhere.json'));
  fails(repo.run('generate'), /Browser Kubb config must use the local contract/);
  assert.deepEqual(readFileSync(barrel), changedBarrel);
  repo.setConfig(config.replace("path: 'types'", "path: '../elsewhere'"));
  fails(repo.run('generate'), /Browser Kubb config must use the local contract/);
  assert.deepEqual(readFileSync(barrel), changedBarrel);
  repo.setConfig(config);
  ok(repo.run('generate'));
  assert.deepEqual(readFileSync(barrel), expectedBarrel);
  assert.throws(() => readFileSync(extra), { code: 'ENOENT' });
  assert.equal(readFileSync(sibling, 'utf8'), 'untouched');
});

test('reports nondeterminism between two clean runs', (t) => {
  const repo = fixture(t);
  repo.setConfig(config.replace("path: 'types'", "path: 'types', banner: () => '// ' + process.cwd()"));
  fails(repo.run('check'), /Non-reproducible output/, /changed: .*\/types\/ListBrowserScans\.ts/);
});
