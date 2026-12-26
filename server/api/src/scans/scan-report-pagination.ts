import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { parseReportQuery, ReportViewError, type ReportKind, type ReportQuery } from './report-query.js';
import { assertScanId } from './scan-parameters.js';

function matchesKind<K extends ReportKind>(
  query: ReportQuery | undefined,
  kind: K,
): query is Extract<ReportQuery, { kind: K }> {
  return query?.kind === kind;
}

export function matchingQuery<K extends ReportKind>(kind: K, rawQuery: unknown) {
  const query = parseReportQuery(kind, rawQuery);

  if (!matchesKind(query, kind)) {
    throw new ReportViewError('INVALID_REPORT_QUERY');
  }

  return query;
}

export function requireReport<T>(report: T | undefined): T {
  if (!report) {
    throw new NotFoundException();
  }

  return report;
}

export function reportException(error: unknown) {
  if (!(error instanceof ReportViewError)) {
    return error;
  }

  if (error.errorCode === 'REPORT_CURSOR_STALE') {
    return new ConflictException({ errorCode: error.errorCode });
  }

  return new BadRequestException({ errorCode: error.errorCode });
}

export type LegacyPage = { start: number; pageSize: number };

export function parseLegacyPage(
  scanId: string,
  cursor: string | undefined,
  limit: string | undefined,
): LegacyPage {
  assertScanId(scanId);

  if (
    (cursor !== undefined && !/^(0|[1-9]\d{0,5})$/.test(cursor)) ||
    (limit !== undefined && !/^(?:[1-9]|[1-9]\d|100)$/.test(limit))
  ) {
    throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
  }

  return { start: Number(cursor ?? 0), pageSize: Number(limit ?? 50) };
}

export function assertPageStart(start: number, total: number): void {
  if (start > total) {
    throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
  }
}

export function archivePage<T>(rows: readonly T[], { start, pageSize }: LegacyPage) {
  const total = rows.length;
  assertPageStart(start, total);
  const end = Math.min(start + pageSize, total);

  return { items: rows.slice(start, end), nextCursor: end < total ? end : null };
}
