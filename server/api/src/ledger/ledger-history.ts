import { createHash } from 'node:crypto';
import { GITHUB_SCAN_SCOPE, type GitHubScanSummary } from '../github/github-report.js';
import { storedImageTag, type LedgerQueries, type ScanSummaryRow } from './ledger-scans.js';

export function imageScanSummary(row: ScanSummaryRow) {
  const imageTag = storedImageTag(row.imageTag);

  return {
    scanId: row.scanId,
    state: row.state,
    digest: row.digest,
    platform: row.platform,
    targetLabel: `${row.registry}/${row.repository}@${row.digest}`,
    ...(imageTag === undefined ? {} : { imageTag }),
    ...(row.createdAt === null ? {} : { createdAt: row.createdAt }),
  };
}

export function hasRequestedTagsTable(db: LedgerQueries): boolean {
  // Never cache absence: another already-open connection may create the table on its first tag write.
  const row = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='scan_requested_tags'")
    .get();

  return row !== undefined;
}

// Delete dependents before the scans themselves, including optional v15 tags.
// Only terminal scans qualify; admission windows have a separate one-day limit.
export function pruneScanHistory(db: LedgerQueries, days: number): number {
  const cutoff = `-${days} days`;
  db.prepare('DELETE FROM admission_windows WHERE minute < ?').run(Math.floor(Date.now() / 60_000) - 1440);
  db.prepare(`DELETE FROM scan_audit WHERE created_at < datetime('now', ?)`).run(cutoff);

  const tables = [
    'scan_checkpoints',
    'scan_cve_evidence',
    'scan_cve_policy',
    'scan_execution_profiles',
    'scan_check_results',
    'scan_archive_results',
    'scan_findings',
    'scan_sbom_components',
    'scan_sbom_results',
    'scan_vuln_findings',
    'scan_vuln_results',
    'scan_events',
    'scan_results',
    'outbox',
  ];

  if (hasRequestedTagsTable(db)) {
    tables.unshift('scan_requested_tags');
  }

  for (const table of tables) {
    db.prepare(
      `DELETE FROM ${table} WHERE scan_id IN (SELECT id FROM scans WHERE terminal_at < datetime('now', ?))`,
    ).run(cutoff);
  }

  return db.prepare(`DELETE FROM scans WHERE terminal_at < datetime('now', ?)`).run(cutoff).changes;
}

export type ScanHistoryPage = {
  scans: Array<
    Pick<ScanSummaryRow, 'scanId' | 'state' | 'createdAt'> & {
      source: 'image' | 'github';
      target: string;
      imageTag?: string;
    }
  >;
  nextCursor: string | null;
};
type HistoryFilter = {
  source: 'all' | 'image' | 'github';
  state: GitHubScanSummary['state'] | null;
  search: string;
};
type HistoryPosition = { bound: number | null; before: number | null };
type HistoryRow = Omit<ScanHistoryPage['scans'][number], 'imageTag'> & {
  createdSeq: number;
  imageTag: string | null;
};
const HISTORY_PAGE_SIZE = 25;

function historyPosition(
  cursor: string | undefined,
  cursorHash: (bound: number, before: number) => string,
): HistoryPosition {
  if (cursor === undefined) {
    return { bound: null, before: null };
  }

  if (!/^[A-Za-z0-9_-]{1,106}$/.test(cursor)) {
    throw new TypeError('Invalid scan history cursor');
  }

  const decoded = Buffer.from(cursor, 'base64url');
  const position = /^1:([1-9]\d{0,15}):([1-9]\d{0,15}):([A-Za-z0-9_-]{43})$/.exec(decoded.toString('utf8'));

  if (!position || decoded.toString('base64url') !== cursor) {
    throw new TypeError('Invalid scan history cursor');
  }

  const bound = Number(position[1]);
  const before = Number(position[2]);

  if (
    !Number.isSafeInteger(bound) ||
    !Number.isSafeInteger(before) ||
    before >= bound ||
    position[3] !== cursorHash(bound, before)
  ) {
    throw new TypeError('Invalid scan history cursor');
  }

  return { bound, before };
}

function historySummary({ scanId, source, target, state, createdAt, imageTag }: HistoryRow) {
  const tag = source === 'image' ? storedImageTag(imageTag) : undefined;

  return { scanId, source, target, state, createdAt, ...(tag === undefined ? {} : { imageTag: tag }) };
}

export class ScanHistoryReader {
  constructor(
    private readonly db: LedgerQueries,
    private readonly subject: string,
  ) {}

  private tagProjection() {
    const tags = hasRequestedTagsTable(this.db);

    return {
      tagColumn: tags ? 't.tag' : 'NULL',
      tagJoin: tags ? 'LEFT JOIN scan_requested_tags t ON t.scan_id=s.id ' : '',
    };
  }

  // The scope-wide bound is only read for the first page. Subsequent cursors pin the same event sequence.
  private latestSequence(scopeOperator: '=' | '<>'): number {
    const row = this.db
      .prepare<[string], { bound: number | null }>(
        `SELECT max(e.seq) AS bound FROM scan_events e JOIN scans s ON s.id=e.scan_id
        WHERE s.scope ${scopeOperator} ?`,
      )
      .get(GITHUB_SCAN_SCOPE);

    return row!.bound ?? 0;
  }

  page(source: 'image' | 'github', cursor: string | undefined, limit: number) {
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (cursor !== undefined && !/^[1-9]\d{0,14}:[1-9]\d{0,14}$/.test(cursor))
    ) {
      throw new TypeError('Invalid pagination');
    }

    const scopeOperator = source === 'github' ? '=' : '<>';
    const bound = cursor ? Number(cursor.split(':')[0]) : this.latestSequence(scopeOperator);
    const last = cursor ? Number(cursor.split(':')[1]) : bound + 1;

    if (!Number.isSafeInteger(bound) || !Number.isSafeInteger(last) || last > bound + 1) {
      throw new TypeError('Invalid pagination');
    }

    // The first event is an AUTOINCREMENT sequence, unlike SQLite's reusable rowid.
    // A scan accepted during pagination cannot enter a prior snapshot, even after prune.
    const { tagColumn, tagJoin } = this.tagProjection();
    const rows = this.db
      .prepare<[string, string, number, number, number], ScanSummaryRow & { createdSeq: number }>(
        `SELECT e.seq AS createdSeq,s.id AS scanId,s.registry,s.repository,s.state,s.digest,s.platform,s.checks,
      strftime('%Y-%m-%dT%H:%M:%fZ', s.created_at) AS createdAt, ${tagColumn} AS imageTag
      FROM scans s ${tagJoin}JOIN scan_events e ON e.seq =
        (SELECT min(seq) FROM scan_events WHERE scan_id = s.id)
      WHERE s.subject=? AND s.scope ${scopeOperator} ? AND e.seq<=? AND e.seq<? ORDER BY e.seq DESC LIMIT ?`,
      )
      .all(this.subject, GITHUB_SCAN_SCOPE, bound, last, limit + 1);

    return {
      rows: rows.slice(0, limit),
      nextCursor: rows.length > limit ? `${bound}:${rows[limit - 1].createdSeq}` : null,
    };
  }

  history(filter: HistoryFilter, cursor: string | undefined): ScanHistoryPage {
    const { source, state, search } = filter;
    const cursorHash = (bound: number, before: number) =>
      createHash('sha256')
        .update(JSON.stringify([this.subject, source, state, search, bound, before]))
        .digest('base64url');
    const position = historyPosition(cursor, cursorHash);
    const rows = this.historyRows(filter, position);
    const scans = rows.slice(0, HISTORY_PAGE_SIZE).map(historySummary);

    if (rows.length <= HISTORY_PAGE_SIZE) {
      return { scans, nextCursor: null };
    }

    const newest = position.bound ?? rows[0].createdSeq;
    const last = rows[HISTORY_PAGE_SIZE - 1].createdSeq;
    const nextCursor = Buffer.from(`1:${newest}:${last}:${cursorHash(newest, last)}`).toString('base64url');

    return { scans, nextCursor };
  }

  private historyRows(filter: HistoryFilter, position: HistoryPosition): HistoryRow[] {
    // Order by the first event so a state change never moves an existing scan to a different position.
    // The pinned references are ASCII. instr treats '%' and '_' as ordinary search characters.
    const { tagColumn, tagJoin } = this.tagProjection();
    const parameters = {
      subject: this.subject,
      source: filter.source,
      state: filter.state,
      search: filter.search,
      bound: position.bound,
      before: position.before,
      githubScope: GITHUB_SCAN_SCOPE,
      fetchLimit: HISTORY_PAGE_SIZE + 1,
    };

    return this.db
      .prepare<typeof parameters, HistoryRow>(
        `
      WITH history AS (
        SELECT e.seq AS createdSeq, s.id AS scanId, s.state, ${tagColumn} AS imageTag,
          CASE WHEN s.scope=@githubScope THEN 'github' ELSE 'image' END AS source,
          CASE WHEN s.scope=@githubScope
            THEN 'https://' || s.registry || '/' || s.repository || '/commit/' || s.digest
            ELSE s.registry || '/' || s.repository || '@' || s.digest END AS target,
          CASE WHEN s.scope=@githubScope
            THEN 'https://' || s.registry || '/' || s.repository || '/commit/' || s.digest
            ELSE s.registry || '/' || s.repository || '@' || s.digest ||
              CASE WHEN ${tagColumn} IS NOT NULL THEN ' ' || s.registry || '/' || s.repository || ':' || ${tagColumn} || '@' || s.digest ELSE '' END
          END AS searchTarget,
          strftime('%Y-%m-%dT%H:%M:%fZ', s.created_at) AS createdAt
        FROM scans s ${tagJoin}JOIN scan_events e ON e.seq = (SELECT min(seq) FROM scan_events WHERE scan_id=s.id)
        WHERE s.subject=@subject AND (@state IS NULL OR s.state=@state)
          AND (@bound IS NULL OR e.seq<=@bound) AND (@before IS NULL OR e.seq<@before)
      )
      SELECT scanId, source, target, state, createdAt, imageTag, createdSeq FROM history
      WHERE (@source='all' OR source=@source) AND (@search='' OR instr(lower(searchTarget), @search)>0)
      ORDER BY createdSeq DESC LIMIT @fetchLimit
    `,
      )
      .all(parameters);
  }
}
