import Database from 'better-sqlite3';
import { createHash, createPublicKey, randomBytes } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, realpathSync, unlinkSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import {
  canonical,
  EXCLUSIONS,
  exact,
  HEX,
  ID,
  integer,
  link,
  one,
  report,
  str,
  target,
  type Capture,
  type ImageLink,
  type Mode,
  type Report,
  type Target,
} from '../../../runtime/src/contract.js';
import { validateCaptureHash } from './runtime-evidence.js';
import type { Invalidation } from '../../../runtime/src/live-port.js';

const APPLICATION_ID = 0x52554e31;
const nowIso = (now: number) => new Date(now).toISOString();
const freshId = () => randomBytes(16).toString('hex');
export class RuntimeFault extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}
export function fault(code: string, status = 400): never {
  throw new RuntimeFault(code, status);
}
export type Enrollment = {
  subject: string;
  target: Target;
  signerId: string;
  publicKey: string;
  fingerprint: string;
  sourceVersion: 'operator-runtime-v1';
};
export type Authority = {
  subject: string;
  target: Target;
  consentId: string;
  nonce: string;
  expiresAt: number;
  epoch: number;
  brokerSubject: string;
};

type RecordRow = { record: string };
type ConsentRow = {
  target_id: string;
  mode: string;
  target_version: number;
  epoch: number;
  nonce: string;
  expires_at: number;
  revoked: number;
  consumed: number;
};
type CaptureRow = {
  id: string;
  subject: string;
  fingerprint: string;
  consent_id: string;
  epoch: number;
  attempt: number;
  state: string;
  report: string;
  created_at: number;
};

function decodeEnrollment(row: RecordRow): Enrollment {
  return JSON.parse(row.record) as Enrollment;
}

function decodeReport(row: CaptureRow): Report {
  return report(JSON.parse(row.report));
}

function decodeLink(row: RecordRow): ImageLink {
  return JSON.parse(row.record) as ImageLink;
}

// Operator input is checked before starting the enrollment transaction.
function checkEnrollment(input: Enrollment): void {
  exact(input, ['subject', 'target', 'signerId', 'publicKey', 'fingerprint', 'sourceVersion']);
  str(input.subject, /^[A-Za-z0-9:_-]{1,128}$/);
  target(input.target);
  str(input.signerId, ID);
  str(input.fingerprint, HEX);
  one(input.sourceVersion, ['operator-runtime-v1']);
  str(input.publicKey, /^[A-Za-z0-9+/]{40,128}={0,2}$/);
  const der = Buffer.from(input.publicKey, 'base64');
  const key = createPublicKey({ key: der, format: 'der', type: 'spki' });

  if (
    key.asymmetricKeyType !== 'ed25519' ||
    createHash('sha256').update(der).digest('hex') !== input.fingerprint ||
    der.toString('base64') !== input.publicKey
  ) {
    fault('INVALID_RUNTIME_INPUT');
  }
}

function allowsMode(enrollment: Enrollment, mode: Mode): boolean {
  return mode === 'imported-historical' ? enrollment.target.importAllowed : enrollment.target.liveAllowed;
}

function isRunningAttempt(row: CaptureRow, attempt: number): boolean {
  return row.state === 'running' && row.attempt === attempt;
}

function checkCaptureBinding(evidence: Capture, authority: Authority, row: CaptureRow): void {
  if (
    evidence.binding.nonce !== authority.nonce ||
    evidence.binding.consentId !== authority.consentId ||
    evidence.binding.authorityEpoch !== authority.epoch ||
    authority.epoch !== row.epoch ||
    evidence.snapshot.containerId !== authority.target.containerId ||
    evidence.snapshot.context.id !== authority.target.context ||
    evidence.snapshot.context.version !== authority.target.contextVersion
  ) {
    fault('NOT_AUTHORIZED', 403);
  }
}

function checkImportBinding(
  enrollment: Enrollment,
  authority: Authority,
  provenance: Report['provenance'],
  nonce?: string,
): void {
  if (
    !provenance ||
    enrollment.signerId !== provenance.signerId ||
    enrollment.sourceVersion !== provenance.sourceVersion ||
    nonce !== authority.nonce
  ) {
    fault('NOT_AUTHORIZED', 403);
  }
}

function checkImageBinding(capture: Report, input: ImageLink): void {
  if (
    !capture.evidence ||
    capture.state !== 'completed' ||
    input.captureHash !== capture.evidence.hash ||
    input.configDigest !== capture.evidence.imageConfigDigest
  ) {
    fault('IMAGE_IDENTITY_MISMATCH');
  }
}

const SQLITE_FILE_SUFFIXES = ['', '-journal', '-wal', '-shm', '.writer'] as const;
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
      member.path === `${path}.writer` ||
      member.stat.uid !== root.uid ||
      (member.stat.mode & 0o777) !== 0o600 ||
      member.stat.nlink !== 1
    ) {
      fault('RUNTIME_UNAVAILABLE', 503);
    }
  }
}

function checkDistinctFamilies(families: DatabaseFamily[]): void {
  const names = new Set<string>();
  const inodes = new Set<string>();
  for (const family of families) {
    for (const member of family) {
      if (names.has(member.path)) {
        fault('RUNTIME_UNAVAILABLE', 503);
      }

      names.add(member.path);

      if (member.stat) {
        const identity = `${member.stat.dev}:${member.stat.ino}`;

        if (inodes.has(identity)) {
          fault('RUNTIME_UNAVAILABLE', 503);
        }

        inodes.add(identity);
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

// Group SQL by operation, keeping preparation at the point of use.
const enrollmentSql = {
  get: 'SELECT record FROM runtime_enrollments WHERE subject=? AND target_id=?',
  targets: 'SELECT record FROM runtime_enrollments WHERE subject=? ORDER BY target_id LIMIT 100',
  subject: 'INSERT OR IGNORE INTO runtime_subjects VALUES(?,?)',
  save: 'INSERT INTO runtime_enrollments VALUES(?,?,?) ON CONFLICT(subject,target_id) DO UPDATE SET record=excluded.record',
  broker: 'SELECT broker_subject FROM runtime_subjects WHERE subject=?',
};

const consentSql = {
  epoch: 'SELECT epoch FROM runtime_meta WHERE singleton=1',
  advance: 'UPDATE runtime_meta SET epoch=epoch+1',
  expire:
    'DELETE FROM runtime_consents WHERE expires_at < ? AND id NOT IN (SELECT consent_id FROM runtime_captures)',
  insert:
    'INSERT INTO runtime_consents(id,subject,target_id,mode,target_version,epoch,nonce,expires_at) VALUES(?,?,?,?,?,?,?,?)',
  get: 'SELECT * FROM runtime_consents WHERE id=? AND subject=?',
  fence: 'SELECT epoch,revoked FROM runtime_consents WHERE subject=? AND id=?',
  revoke: 'UPDATE runtime_consents SET revoked=1 WHERE id=? AND subject=?',
  consume: 'UPDATE runtime_consents SET consumed=1 WHERE id=?',
};

const rateSql = {
  expire: 'DELETE FROM runtime_rate WHERE start <= ?',
  get: 'SELECT count FROM runtime_rate WHERE subject=?',
  increment: 'INSERT INTO runtime_rate VALUES(?,?,1) ON CONFLICT(subject) DO UPDATE SET count=count+1',
};

const counts = {
  rate: 'SELECT count(*) n FROM runtime_rate',
  enrollments: 'SELECT count(*) n FROM runtime_enrollments',
  consents: 'SELECT count(*) n FROM runtime_consents',
  captures: 'SELECT count(*) n FROM runtime_captures',
  owner: 'SELECT count(*) n FROM runtime_captures WHERE subject=?',
  running: "SELECT count(*) n FROM runtime_captures WHERE state='running'",
} as const;

type CountQuery = (typeof counts)[keyof typeof counts];

function count(db: Database.Database, sql: CountQuery, ...params: string[]): number {
  return db.prepare<string[], { n: number }>(sql).get(...params)!.n;
}

function checkCaptureCapacity(db: Database.Database, subject: string): void {
  if (
    count(db, counts.captures) >= 10000 ||
    count(db, counts.owner, subject) >= 1000 ||
    count(db, counts.running) >= 2
  ) {
    fault('RUNTIME_CAPACITY', 429);
  }
}

const captureSql = {
  owned: 'SELECT * FROM runtime_captures WHERE id=? AND subject=?',
  intent: 'SELECT * FROM runtime_captures WHERE subject=? AND intent_key=?',
  running: "SELECT * FROM runtime_captures WHERE state='running'",
  revoked: "SELECT * FROM runtime_captures WHERE subject=? AND consent_id=? AND state='running'",
  history:
    'SELECT id FROM runtime_captures WHERE subject=? AND (? IS NULL OR created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT 21',
  insert: 'INSERT INTO runtime_captures VALUES(?,?,?,?,?,?,1,?,?,?)',
  fail: "UPDATE runtime_captures SET state=?,report=?,attempt=attempt+1 WHERE id=? AND state='running'",
  complete:
    "UPDATE runtime_captures SET state='completed',report=? WHERE id=? AND state='running' AND attempt=?",
  appendEvent: 'INSERT INTO runtime_events(capture_id,state) VALUES(?,?)',
  events: 'SELECT id,state FROM runtime_events WHERE capture_id=? AND id>? ORDER BY id LIMIT 100',
};

const imageSql = {
  links: 'SELECT record FROM runtime_links WHERE capture_id=? ORDER BY image_scan_id LIMIT 8',
  get: 'SELECT record FROM runtime_links WHERE capture_id=? AND image_scan_id=?',
  insert: 'INSERT INTO runtime_links VALUES(?,?,?)',
};

type HistoryParams = [
  subject: string,
  cursor: string | null,
  before: number | null,
  sameTime: number | null,
  beforeId: string | null,
];

// Only the owner-scoped lookup may resolve a cursor or an individual capture.
class CaptureRows {
  constructor(private readonly db: Database.Database) {}

  owned(subject: string, id: string): CaptureRow {
    str(id, ID);
    const row = this.db.prepare<[string, string], CaptureRow>(captureSql.owned).get(id, subject);

    if (!row) {
      fault('NOT_FOUND', 404);
    }

    return row;
  }

  replay(subject: string, key: string, fingerprint: string) {
    str(key, ID);
    str(fingerprint, HEX);
    const prior = this.db.prepare<[string, string], CaptureRow>(captureSql.intent).get(subject, key);

    if (!prior) {
      return;
    }

    if (prior.fingerprint !== fingerprint) {
      fault('RUNTIME_CONFLICT', 409);
    }

    return { captureId: prior.id, created: false as const, attempt: prior.attempt };
  }

  page(subject: string, cursor?: string) {
    const anchor = cursor ? this.owned(subject, str(cursor, ID)) : undefined;

    return this.db
      .prepare<HistoryParams, { id: string }>(captureSql.history)
      .all(subject, cursor ?? null, anchor?.created_at ?? null, anchor?.created_at ?? null, cursor ?? null);
  }

  links(id: string): ImageLink[] {
    return this.db.prepare<[string], RecordRow>(imageSql.links).all(id).map(decodeLink);
  }

  recoverRunning(): void {
    const rows = this.db.prepare<[], CaptureRow>(captureSql.running).all();
    for (const row of rows) {
      this.fail(row, 'INDETERMINATE');
    }
  }

  failRevoked(subject: string, consentId: string): void {
    const rows = this.db.prepare<[string, string], CaptureRow>(captureSql.revoked).all(subject, consentId);
    for (const row of rows) {
      this.fail(row, 'NOT_AUTHORIZED');
    }
  }

  // Persist the transition and its event in the caller's IMMEDIATE transaction.
  private event(id: string, state: Report['state']): void {
    this.db.prepare(captureSql.appendEvent).run(id, state);
  }

  insert(value: Report, key: string, fingerprint: string, authority: Authority, clock: () => number): void {
    this.db
      .prepare(captureSql.insert)
      .run(
        value.captureId,
        value.subject,
        key,
        fingerprint,
        value.consentId,
        authority.epoch,
        'running',
        canonical(value),
        clock(),
      );
    this.event(value.captureId, 'running');
  }

  fail(row: CaptureRow, reason: Report['reason'], cancelled = false): void {
    const value = decodeReport(row);
    value.state = cancelled ? 'cancelled' : 'failed';
    value.reason = reason;
    this.db.prepare(captureSql.fail).run(value.state, canonical(value), row.id);
    this.event(row.id, value.state);
  }

  complete(id: string, attempt: number, value: Report): void {
    report(value);
    this.db.prepare(captureSql.complete).run(canonical(value), id, attempt);
    this.event(id, 'completed');
  }
}

function runningReport(
  subject: string,
  consentId: string,
  mode: Mode,
  authority: Authority,
  clock: () => number,
): Report {
  return {
    captureId: freshId(),
    subject,
    target: authority.target,
    mode,
    state: 'running',
    reason: 'READY',
    createdAt: nowIso(clock()),
    receivedAt: null,
    consentId,
    checksVersion: 'runtime-config-v1',
    resourcePolicyVersion: 'runtime-host-policy-v1',
    evidence: null,
    provenance: null,
    links: [],
    exclusions: EXCLUSIONS,
  };
}

export class RuntimeStore {
  private readonly db!: Database.Database;
  private readonly lock: { path: string; fd: number; inode: number };
  readonly #captures: CaptureRows;

  constructor(
    readonly path: string,
    readonly clock: () => number = Date.now,
    otherPaths: string[] = [],
  ) {
    checkedPath(path, otherPaths, true);
    const lockPath = `${path}.writer`;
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
    this.lock = { path: lockPath, fd, inode: fstatSync(fd).ino };
    try {
      this.db = new Database(path, { fileMustExist: true, timeout: 1000 });

      configureRuntimeDatabase(this.db);
      this.#captures = new CaptureRows(this.db);
      // A read could have occurred before crash. No automatic recapture after recovery.
      this.atomic(() => this.#captures.recoverRunning());
    } catch (e) {
      this.db?.close();
      this.releaseLock();
      throw e;
    }
  }

  private releaseLock(): void {
    closeSync(this.lock.fd);
    try {
      if (lstatSync(this.lock.path).ino === this.lock.inode) {
        unlinkSync(this.lock.path);
      }
    } catch {
      /* operator reconciliation owns replaced lock */
    }
  }

  close(): void {
    this.db.close();
    this.releaseLock();
  }

  private atomic<T>(fn: () => T): T {
    return this.db.transaction(fn).immediate();
  }

  private epoch(): number {
    return this.db.prepare<[], { epoch: number }>(consentSql.epoch).get()!.epoch;
  }

  private rate(subject: string): void {
    const now = this.clock();
    this.db.prepare(rateSql.expire).run(now - 60000);
    const rate = this.db.prepare<[string], { count: number }>(rateSql.get).get(subject);

    if ((rate && rate.count >= 12) || (!rate && count(this.db, counts.rate) >= 1000)) {
      fault('RUNTIME_CAPACITY', 429);
    }

    this.db.prepare(rateSql.increment).run(subject, now);
  }

  // Operator-local method only. No public route accepts enrollment or keys.
  enroll(input: Enrollment): void {
    checkEnrollment(input);
    this.atomic(() => {
      if (
        count(this.db, counts.enrollments) >= 1000 &&
        !this.enrollment(input.subject, input.target.targetId)
      ) {
        fault('RUNTIME_CAPACITY', 429);
      }

      const old = this.enrollment(input.subject, input.target.targetId);

      if (old && input.target.version <= old.target.version) {
        fault('INVALID_RUNTIME_INPUT');
      }

      this.db.prepare(enrollmentSql.subject).run(input.subject, `s-${randomBytes(12).toString('hex')}`);
      this.db.prepare(enrollmentSql.save).run(input.subject, input.target.targetId, canonical(input));
      this.db.prepare(consentSql.advance).run();
    });
  }

  enrollment(subject: string, targetId: string): Enrollment | undefined {
    const row = this.db.prepare<[string, string], RecordRow>(enrollmentSql.get).get(subject, targetId);

    return row ? decodeEnrollment(row) : undefined;
  }

  targets(subject: string): Target[] {
    const rows = this.db.prepare<[string], RecordRow>(enrollmentSql.targets).all(subject);

    return rows.map((row) => target(decodeEnrollment(row).target));
  }

  consent(subject: string, targetId: string, mode: Mode): Authority {
    return this.atomic(() => {
      this.rate(subject);
      const enrollment = this.enrollment(subject, targetId);

      if (!enrollment || !allowsMode(enrollment, mode)) {
        fault('NOT_AUTHORIZED', 403);
      }

      this.db.prepare(consentSql.expire).run(this.clock() - 300000);

      if (count(this.db, counts.consents) >= 10000) {
        fault('RUNTIME_CAPACITY', 429);
      }

      // Allocate an immutable consent identity, not a global validity/revocation epoch.
      this.db.prepare(consentSql.advance).run();
      const id = freshId();
      const nonce = randomBytes(32).toString('hex');
      const expires = this.clock() + 300000;
      this.db
        .prepare(consentSql.insert)
        .run(id, subject, targetId, mode, enrollment.target.version, this.epoch(), nonce, expires);

      return this.authority(subject, id, mode);
    });
  }

  authority(subject: string, consentId: string, mode: Mode, allowConsumed = false): Authority {
    const consent = this.db.prepare<[string, string], ConsentRow>(consentSql.get).get(consentId, subject);
    const enrollment = consent && this.enrollment(subject, consent.target_id);

    if (
      !consent ||
      !enrollment ||
      consent.mode !== mode ||
      consent.revoked ||
      (!allowConsumed && consent.consumed) ||
      consent.expires_at <= this.clock() ||
      consent.target_version !== enrollment.target.version ||
      !allowsMode(enrollment, mode)
    ) {
      fault('NOT_AUTHORIZED', 403);
    }

    const broker = this.db.prepare<[string], { broker_subject: string }>(enrollmentSql.broker).get(subject)!;

    return {
      subject,
      target: enrollment.target,
      consentId,
      nonce: consent.nonce,
      expiresAt: consent.expires_at,
      epoch: consent.epoch,
      brokerSubject: broker.broker_subject,
    };
  }

  revoke(subject: string, id: string): { changed: boolean; fence: Invalidation } {
    return this.atomic(() => {
      str(id, ID);
      const consent = this.db
        .prepare<[string, string], Pick<ConsentRow, 'epoch' | 'revoked'>>(consentSql.fence)
        .get(subject, id);

      if (!consent) {
        fault('NOT_FOUND', 404);
      }

      const fence = { subject, consentId: id, epoch: consent.epoch };

      if (consent.revoked) {
        return { changed: false, fence };
      }

      this.rate(subject);
      this.db.prepare(consentSql.revoke).run(id, subject);
      this.#captures.failRevoked(subject, id);

      return { changed: true, fence };
    });
  }

  replay(
    subject: string,
    key: string,
    fingerprint: string,
  ): { captureId: string; created: false; attempt: number } | undefined {
    return this.#captures.replay(subject, key, fingerprint);
  }

  admit(subject: string): void {
    this.atomic(() => this.rate(subject));
  }

  begin(
    subject: string,
    key: string,
    fingerprint: string,
    consentId: string,
    mode: Mode,
  ): { captureId: string; created: boolean; attempt: number } {
    return this.atomic(() => {
      // Recheck inside the write transaction even after a service-level replay lookup.
      const prior = this.#captures.replay(subject, key, fingerprint);

      if (prior) {
        return prior;
      }

      const authority = this.authority(subject, consentId, mode);
      this.rate(subject);
      checkCaptureCapacity(this.db, subject);

      // The report timestamp and the DB ordering timestamp are separate clock reads.
      const clock = () => this.clock();
      const value = runningReport(subject, consentId, mode, authority, clock);
      this.#captures.insert(value, key, fingerprint, authority, clock);

      return { captureId: value.captureId, created: true, attempt: 1 };
    });
  }

  fail(subject: string, id: string, reason: Report['reason'], attempt: number): void {
    this.atomic(() => {
      const row = this.#captures.owned(subject, id);

      if (isRunningAttempt(row, attempt)) {
        this.#captures.fail(row, reason);
      }
    });
  }

  cancel(
    subject: string,
    id: string,
  ): { changed: boolean; cancelled: boolean; state: Report['state']; fence: Invalidation | null } {
    return this.atomic(() => {
      const row = this.#captures.owned(subject, id);

      if (row.state !== 'running') {
        return {
          changed: false,
          cancelled: row.state === 'cancelled',
          state: row.state as Report['state'],
          fence: null,
        };
      }

      this.rate(subject);
      this.#captures.fail(row, 'CANCELLED', true);
      this.db.prepare(consentSql.revoke).run(row.consent_id, subject);

      return {
        changed: true,
        cancelled: true,
        state: 'cancelled',
        fence: { subject, consentId: row.consent_id, epoch: row.epoch },
      };
    });
  }

  active(subject: string, id: string, attempt: number): boolean {
    return isRunningAttempt(this.#captures.owned(subject, id), attempt);
  }

  private authorizeCommit(
    subject: string,
    row: CaptureRow,
    mode: Mode,
    evidence: Capture,
    provenance: Report['provenance'],
    nonce?: string,
  ): void {
    const authority = this.authority(subject, row.consent_id, mode);
    checkCaptureBinding(evidence, authority, row);
    const age = this.clock() - Date.parse(evidence.endedAt);

    if (age > 300000 || age < -30000) {
      fault('INVALID_RUNTIME_INPUT');
    }

    if (mode === 'imported-historical') {
      const enrollment = this.enrollment(subject, authority.target.targetId)!;
      checkImportBinding(enrollment, authority, provenance, nonce);
    } else if (provenance || evidence.running !== true) {
      fault('TARGET_NOT_RUNNING');
    }
  }

  commit(
    subject: string,
    id: string,
    attempt: number,
    evidence: Capture,
    provenance: Report['provenance'],
    nonce?: string,
  ): boolean {
    validateCaptureHash(evidence);

    return this.atomic(() => {
      const row = this.#captures.owned(subject, id);

      if (!isRunningAttempt(row, attempt)) {
        return false;
      }

      const value = decodeReport(row);
      this.authorizeCommit(subject, row, value.mode, evidence, provenance, nonce);

      this.db.prepare(consentSql.consume).run(row.consent_id);
      value.state = 'completed';
      value.reason = 'READY';
      value.receivedAt = nowIso(this.clock());
      value.evidence = structuredClone(evidence);
      value.provenance = provenance;
      this.#captures.complete(id, attempt, value);

      return true;
    });
  }

  read(subject: string, id: string): Report {
    const value = decodeReport(this.#captures.owned(subject, id));

    if (value.evidence) {
      validateCaptureHash(value.evidence);
    }

    value.links = this.#captures.links(id);

    return report(value);
  }

  history(subject: string, cursor?: string): { captures: Report[]; nextCursor: string | null } {
    const rows = this.#captures.page(subject, cursor);
    const captures: Report[] = [];
    let bytes = 64;
    for (const row of rows.slice(0, 20)) {
      const r = this.read(subject, row.id);
      const size = Buffer.byteLength(canonical(r)) + 1;

      if (bytes + size > 65536) {
        break;
      }

      captures.push(r);
      bytes += size;
    }

    return {
      captures,
      nextCursor: rows.length > captures.length ? (captures.at(-1)?.captureId ?? null) : null,
    };
  }

  events(subject: string, id: string, after: number): { id: number; state: string }[] {
    this.#captures.owned(subject, id);
    integer(after);

    return this.db.prepare<[string, number], { id: number; state: string }>(captureSql.events).all(id, after);
  }

  associate(subject: string, id: string, input: ImageLink): ImageLink {
    link(input);

    return this.atomic(() => {
      const capture = this.read(subject, id);
      checkImageBinding(capture, input);
      const prior = this.db.prepare<[string, string], RecordRow>(imageSql.get).get(id, input.imageScanId);

      if (prior) {
        return decodeLink(prior);
      }

      if (capture.links.length >= 8) {
        fault('RUNTIME_CAPACITY', 429);
      }

      this.db.prepare(imageSql.insert).run(id, input.imageScanId, canonical(input));

      return input;
    });
  }
}
