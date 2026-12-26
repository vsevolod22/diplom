import type Database from 'better-sqlite3';
import {
  canonical,
  HEX,
  ID,
  integer,
  report,
  str,
  type ImageLink,
  type Report,
} from '../../../runtime/src/contract.js';
import {
  checkImageBinding,
  fault,
  type Authority,
  type CaptureRow,
  type RecordRow,
} from './runtime-store-contract.js';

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

export function decodeReport(row: CaptureRow): Report {
  return report(JSON.parse(row.report));
}

function decodeLink(row: RecordRow): ImageLink {
  return JSON.parse(row.record) as ImageLink;
}

// Writes and their events share the caller's IMMEDIATE transaction.
export class CaptureRows {
  constructor(private readonly db: Database.Database) {}

  owned(subject: string, id: string): CaptureRow {
    str(id, ID);
    const row = this.db.prepare<[string, string], CaptureRow>(captureSql.owned).get(id, subject);

    if (!row) {
      fault('NOT_FOUND', 404);
    }

    return row;
  }

  runningAttempt(subject: string, id: string, attempt: number): CaptureRow | undefined {
    const row = this.owned(subject, id);

    return row.state === 'running' && row.attempt === attempt ? row : undefined;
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

  events(subject: string, id: string, after: number) {
    this.owned(subject, id);
    integer(after);

    return this.db.prepare<[string, number], { id: number; state: string }>(captureSql.events).all(id, after);
  }

  links(id: string): ImageLink[] {
    return this.db.prepare<[string], RecordRow>(imageSql.links).all(id).map(decodeLink);
  }

  associate(id: string, capture: Report, input: ImageLink): ImageLink {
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
