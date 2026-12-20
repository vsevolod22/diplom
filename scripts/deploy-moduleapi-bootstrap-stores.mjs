import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { validateModuleApiDeployment } from './public-llm-source-build.mjs';
import { reservationHistorySchema, sealedSnapshotDatabase } from './public-llm-stand.mjs';
import { syncDirectory } from './setup-local-cve.mjs';

const api = new URL('../server/api/', import.meta.url);
const requireApi = createRequire(new URL('package.json', api));
const sidecars = ['-journal', '-wal', '-shm'];
const stores = [
  { name: 'llm-history.sqlite', maxBytes: 8 * 1024 ** 2, verify: verifyHistory },
  { name: 'llm-usage.sqlite', maxBytes: 64 * 1024 ** 2, verify: verifyQuota },
];
const emptyProof = Object.freeze({ historyVersion: 5, quotaVersion: 1, empty: true });

class StoreRefusal extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function need(ok, code = 'B0_LLM_STORES_INVALID') {
  if (!ok) {
    throw new StoreRefusal(code);
  }
}

const stat = (path) => fs.lstatSync(path, { throwIfNoEntry: false, bigint: true });
const sameInode = (a, b) => a.dev === b.dev && a.ino === b.ino;
// Linking changes ctime and the link count, but cannot change the payload.
const samePayloadStamp = (a, b) =>
  sameInode(a, b) && ['uid', 'mode', 'size', 'mtimeNs'].every((key) => a[key] === b[key]);
const sameFile = (a, b) => samePayloadStamp(a, b) && a.ctimeNs === b.ctimeNs && a.nlink === b.nlink;
const noSidecars = (path) => sidecars.every((suffix) => stat(path + suffix) === undefined);

function pinScratchDirectory(directory) {
  const code = 'B0_LLM_SCRATCH_REQUIRED';
  need(typeof directory === 'string' && resolve(directory) === directory, code);
  const child = relative(fs.realpathSync(tmpdir()), directory);
  need(child && !isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep), code);
  const read = () => {
    const current = stat(directory);
    need(
      current?.isDirectory() &&
        current.uid === BigInt(process.getuid()) &&
        (current.mode & 0o7777n) === 0o700n &&
        fs.realpathSync(directory) === directory,
      code,
    );

    return current;
  };
  const initial = read();

  return () => need(sameInode(initial, read()), code);
}

function requireAbsent(paths) {
  need(
    paths.every((path) => stat(path) === undefined && noSidecars(path)),
    'B0_LLM_STORES_PRESENT',
  );
}

function storeStamp(path, maxBytes) {
  const stamp = stat(path);
  need(
    stamp?.isFile() &&
      stamp.nlink === 1n &&
      stamp.uid === BigInt(process.getuid()) &&
      (stamp.mode & 0o7777n) === 0o600n &&
      stamp.size >= 4096n &&
      stamp.size <= BigInt(maxBytes) &&
      noSidecars(path),
  );

  return stamp;
}

// Exact SQLite catalog text is an independent check on the constructors.
// reservationHistorySchema checks both llm_summary catalog entries separately.
const historyCatalog = [
  [
    'table',
    'history_completion_space',
    'history_completion_space',
    'CREATE TABLE history_completion_space(scope TEXT PRIMARY KEY REFERENCES history_head(scope),\n' +
      '          padding BLOB NOT NULL CHECK(length(padding)=102400)) STRICT',
  ],
  [
    'table',
    'history_head',
    'history_head',
    'CREATE TABLE history_head(scope TEXT PRIMARY KEY,epoch TEXT NOT NULL,revision INTEGER NOT NULL,\n' +
      '          content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=524288),content_hash TEXT NOT NULL) STRICT',
  ],
  [
    'table',
    'history_meta',
    'history_meta',
    'CREATE TABLE history_meta(id INTEGER PRIMARY KEY CHECK(id=1),incarnation TEXT NOT NULL) STRICT',
  ],
  ['index', 'sqlite_autoindex_history_completion_space_1', 'history_completion_space', null],
  ['index', 'sqlite_autoindex_history_head_1', 'history_head', null],
];
const quotaCatalog = [
  [
    'table',
    'quota_attempt',
    'quota_attempt',
    `CREATE TABLE quota_attempt (
            id TEXT PRIMARY KEY, user_key TEXT NOT NULL, scan_key TEXT NOT NULL,
            report_hash TEXT NOT NULL, policy_hash TEXT NOT NULL, request_hash TEXT NOT NULL,
            quota_policy TEXT NOT NULL, window INTEGER NOT NULL, expires INTEGER NOT NULL,
            state TEXT NOT NULL CHECK(state IN ('reserved','dispatched','settled','released','fault')),
            reserve_input INTEGER NOT NULL, reserve_output INTEGER NOT NULL, reserve_cost INTEGER NOT NULL,
            input INTEGER NOT NULL CHECK(input>=0), output INTEGER NOT NULL CHECK(output>=0), cost INTEGER NOT NULL CHECK(cost>=0),
            receipt TEXT
          ) STRICT`,
  ],
  ['index', 'quota_cleanup', 'quota_attempt', 'CREATE INDEX quota_cleanup ON quota_attempt(state,window)'],
  [
    'table',
    'quota_meta',
    'quota_meta',
    'CREATE TABLE quota_meta (id INTEGER PRIMARY KEY CHECK(id=1), clock INTEGER NOT NULL) STRICT',
  ],
  ['index', 'quota_scan', 'quota_attempt', 'CREATE INDEX quota_scan ON quota_attempt(scan_key,window,state)'],
  ['index', 'quota_user', 'quota_attempt', 'CREATE INDEX quota_user ON quota_attempt(user_key,window,state)'],
  ['index', 'sqlite_autoindex_quota_attempt_1', 'quota_attempt', null],
];

function verifyCatalog(db, expected, where = '') {
  const rows = db
    .prepare(`SELECT type,name,tbl_name,sql FROM sqlite_schema ${where} ORDER BY name`)
    .raw()
    .all();
  need(isDeepStrictEqual(rows, expected));
}

function verifyHistory(db) {
  verifyCatalog(db, historyCatalog, "WHERE tbl_name <> 'llm_summary'");
  need(reservationHistorySchema(db) === emptyProof.historyVersion);
  const meta = db.prepare('SELECT id,incarnation FROM history_meta').all();
  const incarnation = meta[0]?.incarnation;
  need(
    meta.length === 1 &&
      meta[0].id === 1 &&
      typeof incarnation === 'string' &&
      incarnation.length === 36 &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(incarnation),
  );
  for (const table of ['history_head', 'history_completion_space', 'llm_summary']) {
    need(db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get() === undefined);
  }
}

function verifyQuota(db) {
  need(
    db.pragma('application_id', { simple: true }) === 1145655601 &&
      db.pragma('user_version', { simple: true }) === emptyProof.quotaVersion,
  );
  verifyCatalog(db, quotaCatalog);
  need(
    isDeepStrictEqual(db.prepare('SELECT id,clock FROM quota_meta').raw().all(), [[1, 0]]) &&
      db.prepare('SELECT 1 FROM quota_attempt LIMIT 1').get() === undefined,
  );
}

function inspectPair(
  directory,
  verifyDirectory,
  paths = stores.map((store) => store.name),
  DB = requireApi('better-sqlite3'),
) {
  verifyDirectory();
  const files = stores.map((store, index) => {
    const path = join(directory, paths[index]);

    return { ...store, path, stamp: storeStamp(path, store.maxBytes) };
  });
  const SnapshotDB = sealedSnapshotDatabase(DB);
  for (const file of files) {
    const db = new SnapshotDB(file.path, { readonly: true, fileMustExist: true, timeout: 2000 });
    try {
      db.pragma('query_only=ON');
      db.pragma('trusted_schema=OFF');
      db.exec('BEGIN');
      need(
        db.pragma('page_size', { simple: true }) === 4096 &&
          db.pragma('journal_mode', { simple: true }) === 'delete' &&
          db.pragma('freelist_count', { simple: true }) === 0,
      );
      file.verify(db);
      need(
        db.pragma('integrity_check', { simple: true }) === 'ok' &&
          db.pragma('foreign_key_check').length === 0,
      );
      db.exec('ROLLBACK');
    } finally {
      db.close();
    }
  }
  verifyDirectory();
  need(files.every((file) => sameFile(file.stamp, storeStamp(file.path, file.maxBytes))));

  return files;
}

const constructorProgram = `
  import fs from 'node:fs';
  import { initializeEmptyLlmStores } from './src/llm/bootstrap-stores.ts';
  try {
    process.umask(0o077);
    const { directory, environment } = JSON.parse(fs.readFileSync(0, 'utf8'));
    process.stdout.write(initializeEmptyLlmStores(directory, environment));
  } catch { process.exitCode = 70; }
`;

function constructPair(directory, selection, root) {
  const environment = Object.fromEntries(
    Object.entries(selection.environment).filter(([key]) => key.startsWith('LLM_QUOTA_')),
  );
  const result = spawnSync(
    process.execPath,
    ['--import', 'tsx', '--input-type=module', '-e', constructorProgram],
    {
      cwd: root ? join(root, 'server/api') : fileURLToPath(api),
      env: { PATH: '/usr/bin:/bin', TMPDIR: directory, TSX_DISABLE_CACHE: '1' },
      input: JSON.stringify({ directory, environment }),
      encoding: 'utf8',
      timeout: 30_000,
      killSignal: 'SIGKILL',
      maxBuffer: 65_536,
    },
  );
  need(
    result.status === 0 &&
      result.signal === null &&
      !result.error &&
      result.stderr === '' &&
      result.stdout.length === 64 &&
      /^[a-f0-9]{64}$/.test(result.stdout),
    'B0_LLM_INITIALIZATION_FAILED',
  );

  return result.stdout;
}

function syncFile(file) {
  const fd = fs.openSync(
    file.path,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    need(sameFile(file.stamp, fs.fstatSync(fd, { bigint: true })));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

// Qualify an existing pair of disposable copies. SQLite opens sealed scratch
// copies, so even a WAL-mode header cannot create a sidecar at the input path.
export function verifyB0LlmStores({ directory } = {}) {
  try {
    inspectPair(directory, pinScratchDirectory(directory));

    return emptyProof;
  } catch (error) {
    throw error instanceof StoreRefusal ? error : new StoreRefusal('B0_LLM_STORES_INVALID');
  }
}

// Exported snapshot role names are intentionally different from live filenames.
export function verifyB0LlmSnapshot({ directory, DB, verify }) {
  inspectPair(join(directory, 'llm'), verify, ['auth.sqlite', 'ledger.sqlite'], DB);

  return emptyProof;
}

// First publication into a caller-owned disposable 0700 directory under the
// canonical TMPDIR. No mounted stand paths, config reads or deployment authority.
export function initializeB0LlmStores({ directory, selection, root } = {}) {
  const published = [];
  let verifyDirectory, staging, verifyStaging;
  try {
    verifyDirectory = pinScratchDirectory(directory);
    const targets = stores.map((store) => join(directory, store.name));
    requireAbsent(targets);
    let deployment;
    try {
      deployment = validateModuleApiDeployment(selection);
    } catch {
      throw new StoreRefusal('B0_LLM_CONFIGURATION_INVALID');
    }
    staging = fs.mkdtempSync(join(directory, '.b0-llm-'));
    verifyStaging = pinScratchDirectory(staging);
    const quotaPolicyVersion = constructPair(staging, deployment, root);
    const files = inspectPair(staging, verifyStaging);
    files.forEach(syncFile);

    verifyDirectory();
    requireAbsent(targets);
    for (const [index, path] of targets.entries()) {
      verifyDirectory();
      verifyStaging();
      const file = files[index];
      requireAbsent([path]);
      need(sameFile(file.stamp, storeStamp(file.path, file.maxBytes)));
      // Unlike rename, link fails atomically if the target already exists.
      fs.linkSync(file.path, path);
      published.push({ path, stamp: file.stamp });
      fs.unlinkSync(file.path);
    }
    verifyStaging();
    fs.rmdirSync(staging);
    staging = undefined;
    syncDirectory(directory);
    const final = inspectPair(directory, verifyDirectory);
    need(final.every((file, index) => samePayloadStamp(file.stamp, files[index].stamp)));

    return Object.freeze({
      ...emptyProof,
      model: deployment.environment.MODULEAPI_MODEL,
      quotaPolicyVersion,
      lifetimeUserCostMicros: Number(deployment.environment.LLM_QUOTA_LIFETIME_USER_COST_MICROS),
    });
  } catch (error) {
    try {
      if (published.length || staging) {
        verifyDirectory();
      }

      for (const file of published.reverse()) {
        const current = stat(file.path);

        if (!current) {
          continue;
        }

        need(samePayloadStamp(current, file.stamp));
        fs.unlinkSync(file.path);
      }

      if (staging) {
        verifyStaging();
        fs.rmSync(staging, { recursive: true });
      }

      if (published.length) {
        syncDirectory(directory);
      }
    } catch {
      throw new StoreRefusal('B0_LLM_STORES_HOLD');
    }

    if (error?.code === 'EEXIST') {
      throw new StoreRefusal('B0_LLM_STORES_PRESENT');
    }

    throw error instanceof StoreRefusal ? error : new StoreRefusal('B0_LLM_INITIALIZATION_FAILED');
  }
}
