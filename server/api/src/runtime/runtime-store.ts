import type Database from 'better-sqlite3';
import { randomBytes } from 'node:crypto';
import {
  canonical,
  EXCLUSIONS,
  ID,
  link,
  report,
  str,
  target,
  type Capture,
  type ImageLink,
  type Mode,
  type Report,
  type Target,
} from '../../../runtime/src/contract.js';
import type { Invalidation } from '../../../runtime/src/live-port.js';
import { validateCaptureHash } from './runtime-evidence.js';
import { decodeReport, type CaptureRows } from './runtime-store-captures.js';
import {
  allowsMode,
  checkCaptureBinding,
  checkEnrollment,
  checkImportBinding,
  fault,
  type Authority,
  type CaptureRow,
  type Enrollment,
  type RecordRow,
} from './runtime-store-contract.js';
import { closeRuntimeWriter, openRuntimeWriter, type WriterLock } from './runtime-store-database.js';

export { RuntimeFault, fault, type Authority, type Enrollment } from './runtime-store-contract.js';
export { checkedPath, initializeRuntimeStore } from './runtime-store-database.js';

const nowIso = (now: number) => new Date(now).toISOString();
const freshId = () => randomBytes(16).toString('hex');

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

function decodeEnrollment(row: RecordRow): Enrollment {
  return JSON.parse(row.record) as Enrollment;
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
  private readonly db: Database.Database;
  private readonly lock: WriterLock;
  readonly #captures: CaptureRows;

  constructor(
    readonly path: string,
    readonly clock: () => number = Date.now,
    otherPaths: string[] = [],
  ) {
    const writer = openRuntimeWriter(path, otherPaths);
    this.db = writer.db;
    this.lock = writer.lock;
    this.#captures = writer.captures;
  }

  close(): void {
    closeRuntimeWriter(this.db, this.lock);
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
      const row = this.#captures.runningAttempt(subject, id, attempt);

      if (row) {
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
    return this.#captures.runningAttempt(subject, id, attempt) !== undefined;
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
      const row = this.#captures.runningAttempt(subject, id, attempt);

      if (!row) {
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
    return this.#captures.events(subject, id, after);
  }

  associate(subject: string, id: string, input: ImageLink): ImageLink {
    link(input);

    return this.atomic(() => {
      const capture = this.read(subject, id);

      return this.#captures.associate(id, capture, input);
    });
  }
}
