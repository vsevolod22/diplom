import Database from 'better-sqlite3';
import { closeSync, constants, fstatSync, lstatSync, openSync, realpathSync, unlinkSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { CaptureRows } from './runtime-store-captures.js';
import { fault, RuntimeFault } from './runtime-store-contract.js';

const APPLICATION_ID = 0x52554e31;
const WRITER_SUFFIX = '.writer';
const SQLITE_FILE_SUFFIXES = ['', '-journal', '-wal', '-shm', WRITER_SUFFIX] as const;

function databaseFamily(path: string) {
  if (!isAbsolute(path) || resolve(path) !== path || path.includes('\0')) {
    fault('RUNTIME_UNAVAILABLE', 503);
  }

  // Missing leaves are allowed, missing/aliased parents are not. Never follow a dangling leaf
  // or normalize an operator's alias into a different write target.
  const parent = dirname(path);

  if (realpathSync(parent) !== parent || !lstatSync(parent).isDirectory()) {
    fault('RUNTIME_UNAVAILABLE', 503);
  }

  return SQLITE_FILE_SUFFIXES.map((suffix) => {
    const member = path + suffix;
    const stat = lstatSync(member, { throwIfNoEntry: false });

    if (stat && (!stat.isFile() || stat.isSymbolicLink() || realpathSync(member) !== member)) {
      fault('RUNTIME_UNAVAILABLE', 503);
    }

    return { path: member, stat };
  });
}

type DatabaseFamily = ReturnType<typeof databaseFamily>;

function checkPrivateFamily(path: string, own: DatabaseFamily, exists: boolean): void {
  const root = lstatSync(dirname(path));

  if (root.uid !== process.getuid?.() || (root.mode & 0o777) !== 0o700) {
    fault('RUNTIME_UNAVAILABLE', 503);
  }

  if (exists && !own[0].stat) {
    fault('RUNTIME_UNAVAILABLE', 503);
  }

  for (const member of own) {
    if (!member.stat) {
      continue;
    }

    // Init requires the entire namespace to be empty. Reopen may recover SQLite-owned
    // sidecars, but never adopt a lock or a shared/aliased/non-private sidecar.
    if (
      !exists ||
      member.path === path + WRITER_SUFFIX ||
      member.stat.uid !== root.uid ||
      (member.stat.mode & 0o777) !== 0o600 ||
      member.stat.nlink !== 1
    ) {
      fault('RUNTIME_UNAVAILABLE', 503);
    }
  }
}

function addDistinct(seen: Set<string>, identity: string): void {
  if (seen.has(identity)) {
    fault('RUNTIME_UNAVAILABLE', 503);
  }

  seen.add(identity);
}

function checkDistinctFamilies(families: DatabaseFamily[]): void {
  const names = new Set<string>();
  const inodes = new Set<string>();
  for (const family of families) {
    for (const { path, stat } of family) {
      addDistinct(names, path);

      if (stat) {
        addDistinct(inodes, `${stat.dev}:${stat.ino}`);
      }
    }
  }
}

export function checkedPath(path: string, otherPaths: string[], exists: boolean): string {
  try {
    const own = databaseFamily(path);
    checkPrivateFamily(path, own, exists);
    checkDistinctFamilies([own, ...otherPaths.filter(Boolean).map(databaseFamily)]);

    return path;
  } catch {
    // ENOENT is tolerated only for a leaf via lstat's explicit option above. Permission,
    // missing parent, symlink-loop and other identity failures are not absence evidence.
    return fault('RUNTIME_UNAVAILABLE', 503);
  }
}

const authoritySchema = `CREATE TABLE runtime_meta(singleton INTEGER PRIMARY KEY CHECK(singleton=1), epoch INTEGER NOT NULL);
INSERT INTO runtime_meta VALUES(1,1);
CREATE TABLE runtime_subjects(subject TEXT PRIMARY KEY, broker_subject TEXT NOT NULL UNIQUE);
CREATE TABLE runtime_enrollments(subject TEXT NOT NULL, target_id TEXT NOT NULL, record TEXT NOT NULL, PRIMARY KEY(subject,target_id));
CREATE TABLE runtime_consents(id TEXT PRIMARY KEY, subject TEXT NOT NULL, target_id TEXT NOT NULL, mode TEXT NOT NULL, target_version INTEGER NOT NULL, epoch INTEGER NOT NULL, nonce TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, consumed INTEGER NOT NULL DEFAULT 0);`;

const captureSchema = `CREATE TABLE runtime_captures(id TEXT PRIMARY KEY, subject TEXT NOT NULL, intent_key TEXT NOT NULL, fingerprint TEXT NOT NULL, consent_id TEXT NOT NULL, epoch INTEGER NOT NULL, attempt INTEGER NOT NULL, state TEXT NOT NULL, report TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(subject,intent_key));
CREATE TABLE runtime_events(id INTEGER PRIMARY KEY AUTOINCREMENT, capture_id TEXT NOT NULL REFERENCES runtime_captures(id), state TEXT NOT NULL);
CREATE TABLE runtime_links(capture_id TEXT NOT NULL REFERENCES runtime_captures(id), image_scan_id TEXT NOT NULL, record TEXT NOT NULL, PRIMARY KEY(capture_id,image_scan_id));`;

const schema = `
${authoritySchema}
${captureSchema}
CREATE TABLE runtime_rate(subject TEXT PRIMARY KEY, start INTEGER NOT NULL, count INTEGER NOT NULL);
CREATE TRIGGER runtime_terminal_immutable BEFORE UPDATE ON runtime_captures WHEN OLD.state!='running' BEGIN SELECT RAISE(ABORT,'terminal immutable'); END;
CREATE TRIGGER runtime_links_immutable BEFORE UPDATE ON runtime_links BEGIN SELECT RAISE(ABORT,'link immutable'); END;
`;

// Explicit operator init; the request-serving constructor never creates or migrates a DB.
export function initializeRuntimeStore(path: string, otherPaths: string[] = []): void {
  checkedPath(path, otherPaths, false);
  const fd = openSync(
    path,
    constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
    0o600,
  );
  closeSync(fd);
  const db = new Database(path);
  try {
    db.transaction(() => {
      db.exec(schema);
      db.pragma(`application_id=${APPLICATION_ID}`);
      db.pragma('user_version=1');
    })();
  } finally {
    db.close();
  }
}

function configureRuntimeDatabase(db: Database.Database): void {
  if (
    db.pragma('application_id', { simple: true }) !== APPLICATION_ID ||
    db.pragma('user_version', { simple: true }) !== 1
  ) {
    fault('RUNTIME_UNAVAILABLE', 503);
  }

  db.pragma('journal_mode=WAL');
  db.pragma('foreign_keys=ON');
  db.pragma('synchronous=FULL');
}

export type WriterLock = { path: string; fd: number; inode: number };

function acquireWriterLock(path: string): WriterLock {
  const lockPath = path + WRITER_SUFFIX;
  let fd: number;
  try {
    fd = openSync(
      lockPath,
      constants.O_CREAT | constants.O_EXCL | constants.O_RDWR | constants.O_NOFOLLOW,
      0o600,
    );
  } catch {
    throw new RuntimeFault('RUNTIME_UNAVAILABLE', 503);
  }

  return { path: lockPath, fd, inode: fstatSync(fd).ino };
}

// Close SQLite before releasing the writer, including on failed startup.
export function closeRuntimeWriter(db: Database.Database | undefined, lock: WriterLock): void {
  db?.close();
  closeSync(lock.fd);
  try {
    if (lstatSync(lock.path).ino === lock.inode) {
      unlinkSync(lock.path);
    }
  } catch {
    /* operator reconciliation owns replaced lock */
  }
}

export function openRuntimeWriter(path: string, otherPaths: string[]) {
  checkedPath(path, otherPaths, true);
  const lock = acquireWriterLock(path);
  let db: Database.Database | undefined;
  try {
    db = new Database(path, { fileMustExist: true, timeout: 1000 });
    configureRuntimeDatabase(db);
    const captures = new CaptureRows(db);
    // A read could have occurred before the crash. Never recapture on recovery.
    db.transaction(() => captures.recoverRunning()).immediate();

    return { db, lock, captures };
  } catch (error) {
    closeRuntimeWriter(db, lock);
    throw error;
  }
}
