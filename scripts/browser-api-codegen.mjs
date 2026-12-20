import { spawnSync } from 'node:child_process';
import {
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { isAbsolute, join, posix, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const input = 'contracts/browser/openapi.json';
const output = 'src/shared/api/generated/browser';
const config = 'kubb.config.ts';
const kubb = join(project, 'node_modules', '.bin', 'kubb');
const allowedOperations = [
  ['/api/v1/browser/scans', 'listBrowserScans'],
  ['/api/v1/auth/password-reset/status', 'getPasswordResetStatus'],
];

function directory(root, relative, create = false) {
  let path = root;
  for (const part of relative.split('/')) {
    path = join(path, part);
    const entry = lstatSync(path, { throwIfNoEntry: false });

    if (!entry && create) {
      mkdirSync(path);
    } else if (!entry) {
      return undefined;
    } else if (!entry.isDirectory()) {
      throw new Error(`Not a plain directory: ${path}`);
    }
  }

  return path;
}

function readProjectFile(relative) {
  const path = join(project, relative);

  if (
    (relative.includes('/') && !directory(project, posix.dirname(relative))) ||
    !lstatSync(path, { throwIfNoEntry: false })?.isFile()
  ) {
    throw new Error(`Expected a local regular file at ${relative}`);
  }

  return readFileSync(path);
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const forbiddenKeys = new Set([
  '$id',
  '$schema',
  '$dynamicRef',
  '$recursiveRef',
  'externalValue',
  'callbacks',
  'webhooks',
  'pathItems',
]);

function validateSnapshot(bytes) {
  let schema;
  try {
    schema = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new Error(`${input}: expected valid JSON`);
  }

  const hasOpenApiHeader =
    isObject(schema) &&
    schema.openapi === '3.0.3' &&
    isObject(schema.info) &&
    typeof schema.info.title === 'string' &&
    typeof schema.info.version === 'string';

  if (!hasOpenApiHeader) {
    throw new Error(`${input}: expected an OpenAPI 3.0.3 document`);
  }

  if (!isObject(schema.paths) || Object.keys(schema.paths).length !== allowedOperations.length) {
    throw new Error(`${input}: expected exactly ${allowedOperations.length} allowlisted paths`);
  }

  for (const [route, operationId] of allowedOperations) {
    const pathItem = schema.paths[route];

    const hasOnlyExpectedGet =
      isObject(pathItem) &&
      Object.keys(pathItem).length === 1 &&
      isObject(pathItem.get) &&
      pathItem.get.operationId === operationId;

    if (!hasOnlyExpectedGet) {
      throw new Error(`${input}: expected only GET ${route} with operationId ${operationId}`);
    }
  }

  function visit(value, at) {
    if (value === null || typeof value !== 'object') {
      return;
    }

    for (const [key, child] of Object.entries(value)) {
      const location = `${at}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;

      const isReference = key === '$ref' || key === 'operationRef';

      if (isReference && (typeof child !== 'string' || !child.startsWith('#'))) {
        throw new Error(`${input}#${location}: only same-document fragment references are allowed`);
      }

      if (forbiddenKeys.has(key)) {
        throw new Error(`${input}#${location}: ${key} is not allowed in the closed browser contract`);
      }

      if (key === 'servers' && (!Array.isArray(child) || child.some((server) => server?.url !== '/'))) {
        throw new Error(`${input}#${location}: only the same-origin server / is allowed`);
      }

      visit(child, location);
    }
  }

  visit(schema, '');

  return schema;
}

async function validateOpenApi(schema) {
  // The generation plugin logs validation failures but does not propagate them.
  const require = createRequire(import.meta.url);
  const requireFromOasPlugin = createRequire(require.resolve('@kubb/plugin-oas/package.json'));
  const { parse } = requireFromOasPlugin('@kubb/oas');
  try {
    await (await parse(schema, { canBundle: false, enablePaths: false })).validate();
  } catch (error) {
    throw new Error(`${input}: ${error.message}`);
  }
}

// Kubb 4.36 checks for updates before loading its config, even with telemetry off.
// This blocks its DNS probe and Node network I/O; the local config and installed deps are trusted code.
const offlinePreload = `
import dns from 'node:dns/promises';
import net from 'node:net';
import dgram from 'node:dgram';
import { syncBuiltinESMExports } from 'node:module';
const offline = () => { throw new Error('Network disabled for browser API codegen'); };
dns.resolve = async () => offline();
net.Socket.prototype.connect = offline;
dgram.createSocket = offline;
globalThis.fetch = async () => offline();
syncBuiltinESMExports();
`;

// The copied config may only hand Kubb the exact bytes we just validated and
// may only clean the generated directory of this temporary checkout.
const guardedConfig = `
import { isAbsolute, relative, resolve, sep } from 'node:path';
import config from './kubb.project.config.ts';
const local = (value, path) => value === path || value === './' + path;
function outsideOutput(plugin) {
  const path = plugin?.options?.output?.path;
  if (path === undefined) return false;
  if (typeof path !== 'string' || isAbsolute(path)) return true;
  const subpath = relative(config.output.path, resolve(config.output.path, path));
  return isAbsolute(subpath) || subpath === '..' || subpath.startsWith('..' + sep);
}
if (
  ![undefined, '.', './'].includes(config?.root) ||
  !local(config?.input?.path, ${JSON.stringify(input)}) || 'data' in config.input ||
  !local(config?.output?.path, ${JSON.stringify(output)}) ||
  config.output.storage || config.output.format || config.output.lint || config.hooks || config.devtools ||
  !Array.isArray(config.plugins) || config.plugins.some(outsideOutput)
) {
  const message = 'Browser Kubb config must use the local contract and generated directory without hooks, devtools or external tools';
  console.error(message);
  throw new Error(message);
}
export default config;
`;

function generate(root, schema, projectConfig) {
  writeFileSync(join(directory(root, posix.dirname(input), true), 'openapi.json'), schema);
  writeFileSync(join(root, 'kubb.project.config.ts'), projectConfig);
  writeFileSync(join(root, config), guardedConfig);
  writeFileSync(join(root, 'package.json'), '{"private":true,"type":"module"}\n');
  const preload = join(root, 'offline.mjs');
  writeFileSync(preload, offlinePreload);
  symlinkSync(join(project, 'node_modules'), join(root, 'node_modules'), 'junction');

  // pnpm exec may prune the shared node_modules through the scratch project's symlink.
  const result = spawnSync(kubb, ['generate', '--config', config], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: root,
      TMPDIR: root,
      CI: 'true',
      LANG: 'C',
      LC_ALL: 'C',
      TZ: 'UTC',
      NO_COLOR: '1',
      JITI_FS_CACHE: '0',
      COREPACK_ENABLE_NETWORK: '0',
      KUBB_DISABLE_TELEMETRY: '1',
      NODE_OPTIONS: `--import=${pathToFileURL(preload).href}`,
    },
    stdio: 'inherit',
    timeout: 120_000,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`Kubb failed (${result.signal ?? `exit ${result.status}`})`);
  }

  const generated = directory(root, output);
  const tree = generated ? readTree(generated) : new Map();

  if (![...tree.values()].some(Buffer.isBuffer)) {
    throw new Error(`Kubb produced no files in ${output}`);
  }

  return { generated, tree };
}

function readTree(root) {
  const tree = new Map();
  function walk(dir, prefix) {
    for (const name of readdirSync(dir).sort()) {
      const relative = prefix + name;
      const path = join(dir, name);
      const entry = lstatSync(path);

      if (entry.isDirectory()) {
        tree.set(relative, null);
        walk(path, `${relative}/`);
      } else if (entry.isFile()) {
        tree.set(relative, readFileSync(path));
      } else {
        throw new Error(`${output}/${relative}: symlinks and special files are not allowed`);
      }
    }
  }

  walk(root, '');

  return tree;
}

function compare(expected, actual, label) {
  const drift = [];
  for (const path of [...new Set([...expected.keys(), ...actual.keys()])].sort()) {
    const left = expected.get(path);
    const right = actual.get(path);
    const change =
      left === undefined
        ? 'extra'
        : right === undefined
          ? 'missing'
          : left === right || (Buffer.isBuffer(left) && Buffer.isBuffer(right) && left.equals(right))
            ? ''
            : 'changed';

    if (change) {
      drift.push(`  ${change}: ${output}/${path}`);
    }
  }

  return drift.length ? [`${label}:`, ...drift] : [];
}

function publish(generated) {
  const parent = directory(project, posix.dirname(output), true);
  const target = join(project, output);
  const existing = directory(parent, posix.basename(output));
  // Stage beside the target so both directory moves stay on the same filesystem.
  const stage = mkdtempSync(join(parent, '.browser-codegen-'));
  const next = join(stage, 'next');
  const backup = join(stage, 'previous');
  let keepBackup = false;
  try {
    cpSync(generated, next, { recursive: true });

    if (existing) {
      renameSync(target, backup);
    }

    try {
      renameSync(next, target);
    } catch (error) {
      if (existing) {
        try {
          renameSync(backup, target);
        } catch {
          keepBackup = true;
          throw new Error(`Cannot restore the previous output; backup retained at ${backup}`, {
            cause: error,
          });
        }
      }

      throw error;
    }
  } finally {
    if (!keepBackup) {
      rmSync(stage, { recursive: true, force: true });
    }
  }
}

async function run([mode, ...rest]) {
  if (rest.length || (mode !== 'generate' && mode !== 'check')) {
    throw new Error('Usage: node scripts/browser-api-codegen.mjs <generate|check>');
  }

  const schema = readProjectFile(input);
  const document = validateSnapshot(schema);
  const projectConfig = readProjectFile(config);

  if (!lstatSync(kubb, { throwIfNoEntry: false })) {
    throw new Error('Local Kubb is not installed; install the locked dependencies first');
  }

  await validateOpenApi(document);

  const tempParent = realpathSync(tmpdir());
  const fromProject = relative(realpathSync(project), tempParent);

  if (
    fromProject === '' ||
    (fromProject !== '..' && !fromProject.startsWith(`..${sep}`) && !isAbsolute(fromProject))
  ) {
    throw new Error('The system temporary directory must be outside the project');
  }

  const temp = mkdtempSync(join(tempParent, 'diplom-browser-codegen-'));
  try {
    const first = generate(directory(temp, 'first', true), schema, projectConfig);

    if (mode === 'generate') {
      publish(first.generated);
      console.log(`Generated ${output}`);

      return;
    }

    const second = generate(directory(temp, 'second', true), schema, projectConfig);
    const working = directory(project, output);
    const drift = [
      ...compare(first.tree, second.tree, 'Non-reproducible output (first run → second run)'),
      ...compare(
        first.tree,
        working ? readTree(working) : new Map(),
        'Working tree drift (generation → working tree)',
      ),
    ];

    if (drift.length) {
      throw new Error(drift.join('\n'));
    }

    console.log(`Verified reproducible ${output}`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  console.error(`Browser API codegen: ${error.message}`);
  process.exitCode = 1;
}
