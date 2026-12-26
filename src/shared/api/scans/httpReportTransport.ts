import { assertAnalystReviewRoute, parseAnalystReview, parseAnalystReviewCommand } from './analystReview';
import {
  ReportCursorResetError,
  ReportQueryError,
  ReportViewContractError,
  reportViewSearch,
  type ReportKind,
  type ReportQueries,
} from './reportView';
import { parseScanDependencies } from './scanDependencies';
import { ScanHttpError } from './scanHttpError';
import {
  BROWSER_SCANS_PATH,
  parseCurrentResults,
  parseCurrentSbom,
  parseCurrentVuln,
  sameOriginScanUrl,
  type ScanTransport,
} from './scanTransport';

type Request = (path: string, signal?: AbortSignal, body?: object) => Promise<unknown>;
type Reports = Pick<ScanTransport, 'results' | 'sbom' | 'dependencies' | 'vuln' | 'analystReview'>;
const routes = { secret: '/results', sbom: '/sbom', vuln: '/vuln' } as const;

function legacyReportPath(path: string, cursor: string | undefined): string {
  if (cursor !== undefined && !/^(0|[1-9]\d{0,5})$/.test(cursor)) {
    throw new Error('Недопустимая страница');
  }

  return `${path}?limit=50${cursor === undefined ? '' : `&cursor=${cursor}`}`;
}

function analystReviewPath(scanId: string, findingId: string): string {
  assertAnalystReviewRoute(scanId, findingId);

  return `${BROWSER_SCANS_PATH}/${scanId}/vuln/${findingId}/review`;
}

// Only report-v1 uses query-bound cursors. Legacy reads retain the raw HTTP and JSON errors.
async function reportRequest<T>(
  request: Request,
  path: string,
  signal: AbortSignal | undefined,
  decode: (value: unknown) => T,
): Promise<T> {
  try {
    return decode(await request(path, signal));
  } catch (error) {
    if (error instanceof ScanHttpError && error.status === 400) {
      if (error.code === 'INVALID_REPORT_QUERY') {
        throw new ReportQueryError();
      }

      if (error.code === 'INVALID_PAGINATION') {
        throw new ReportViewContractError();
      }
    }

    if (
      error instanceof ScanHttpError &&
      ((error.status === 400 && error.code === 'REPORT_CURSOR_QUERY_MISMATCH') ||
        (error.status === 409 && error.code === 'REPORT_CURSOR_STALE'))
    ) {
      throw new ReportCursorResetError();
    }

    if (error instanceof SyntaxError) {
      throw new ReportViewContractError();
    }

    throw error;
  }
}

export function createReportTransport(request: Request): Reports {
  function reader<K extends ReportKind, T>(
    kind: K,
    parse: (value: unknown, query?: ReportQueries[K], cursor?: string) => T,
  ) {
    const suffix = routes[kind];

    return async (id: string, cursor?: string, signal?: AbortSignal, query?: ReportQueries[K]) => {
      const path = sameOriginScanUrl(`${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}${suffix}`, id, suffix);

      if (query) {
        const url = `${path}?${reportViewSearch(kind, query, cursor)}`;

        return reportRequest(request, url, signal, (value) => parse(value, query, cursor));
      }

      // Only legacy results treat an empty cursor as the first page.
      const page = kind === 'secret' ? cursor || undefined : cursor;

      return parse(await request(legacyReportPath(path, page), signal));
    };
  }

  return {
    results: reader('secret', parseCurrentResults),
    sbom: reader('sbom', parseCurrentSbom),
    async dependencies(id, signal) {
      const path = sameOriginScanUrl(
        `${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}/sbom/dependencies`,
        id,
        '/sbom/dependencies',
      );

      return parseScanDependencies(await request(path, signal), id);
    },
    vuln: reader('vuln', parseCurrentVuln),
    analystReview: {
      async read(scanId, findingId, signal) {
        const path = analystReviewPath(scanId, findingId);

        return parseAnalystReview(await request(path, signal), scanId, findingId);
      },
      async save(scanId, findingId, body, signal) {
        const path = analystReviewPath(scanId, findingId);
        const command = parseAnalystReviewCommand(body);

        return parseAnalystReview(await request(path, signal, command), scanId, findingId, command);
      },
    },
  };
}
