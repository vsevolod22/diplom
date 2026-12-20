import { z } from 'zod';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { parseScanListCursor, ScanListIdentityError } from './scanTransport';
import { readGitHubGenerationFailure, type GitHubGenerationFailure } from './githubGenerationFailure';

export const GITHUB_SCANS_PATH = '/api/v1/browser/github-scans';
const ENDPOINT = GITHUB_SCANS_PATH;
const REQUEST_TIMEOUT_MS = 15_000;
const LUNA_GENERATION_TIMEOUT_MS = 95_000;
// Keep the raw URL grammar aligned with the server's GitHub commit reference parser.
const COMMIT_URL =
  /^https:\/\/github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38})\/([a-zA-Z0-9._-]{1,100})\/commit\/([0-9a-fA-F]{40})$/;

export function canonicalGitHubCommitUrl(value: string): string | null {
  const match = COMMIT_URL.exec(value);

  if (!match || match[0] !== value) {
    return null;
  }

  const repository = match[2].toLowerCase();

  if (repository === '.' || repository === '..' || repository.endsWith('.git')) {
    return null;
  }

  return value.toLowerCase();
}

const commitUrl = z.string().refine((value) => canonicalGitHubCommitUrl(value) === value);
const scanId = z
  .string()
  .length(36)
  .regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
const timestamp = z.iso.datetime();
// Persisted report timestamps require seconds and allow up to nine fractional digits.
const reportTimestamp = timestamp.regex(/T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/);
const state = z.enum(['queued', 'running', 'completed', 'partial', 'failed', 'cancelled']);
const stage = z.enum(['download', 'inspection', 'analysis', 'saving']);
const outcome = z.enum(['checked', 'partial', 'unsupported', 'failed']);
const failureCode = z.enum([
  'GITHUB_NOT_FOUND',
  'GITHUB_UNAVAILABLE',
  'GITHUB_RATE_LIMITED',
  'GITHUB_ARCHIVE_UNSUPPORTED',
  'SOURCE_SCAN_FAILED',
]);
const path = z
  .string()
  .min(1)
  .max(512)
  .refine(
    (value) =>
      Array.from(value).every((character) => character >= ' ') &&
      !/[\u007f\\:\u202a-\u202e\u2066-\u2069]/u.test(value),
  )
  .refine((value) => value.split('/').every((part) => part && part !== '.' && part !== '..'));
const packageName = z
  .string()
  .max(214)
  .regex(/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i);
const version = z.string().regex(/^[0-9][a-z0-9._+-]{0,127}$/i);
const advisorySummary = z
  .string()
  .min(1)
  .max(400)
  .refine(
    (value) =>
      // eslint-disable-next-line no-control-regex -- Intentionally reject control characters.
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value) &&
      !/\b(?:https?:\/\/|www\.)\S+/i.test(value) &&
      !/[<>]/.test(value),
  );
const fileCount = z.int().min(0).max(50_000);

function hasResults(value: z.infer<typeof outcome>) {
  return value === 'checked' || value === 'partial';
}

const staticCoverage = z.strictObject({
  inScope: fileCount,
  outOfScope: fileCount,
  invalidName: fileCount,
  tooLarge: fileCount,
  fileLimit: fileCount,
  totalBytesLimit: fileCount,
  unsupportedFormat: fileCount,
  archiveOmitted: fileCount,
});
const staticResult = z
  .strictObject({
    outcome,
    inspectedFiles: fileCount,
    findings: z
      .array(
        z.strictObject({
          ruleId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i),
          path: path.nullable(),
          line: z.int().min(1).max(5_000_000).nullable(),
        }),
      )
      .max(256),
    findingsComplete: z.boolean().optional(),
    coverage: staticCoverage.optional(),
  })
  .refine((value) => hasResults(value.outcome) || value.findings.length === 0)
  .refine(
    (value) =>
      !value.coverage ||
      (value.coverage.inScope + value.coverage.outOfScope + value.coverage.invalidName <= 50_000 &&
        value.coverage.inScope ===
          value.coverage.tooLarge +
            value.coverage.fileLimit +
            value.coverage.totalBytesLimit +
            value.coverage.unsupportedFormat +
            value.inspectedFiles),
  );

// Browser-only mirror of github-report.ts. Strict objects keep source and raw scanner fields out.
const report = z
  .strictObject({
    version: z.literal(1),
    commitUrl,
    archiveSha256: z
      .string()
      .length(64)
      .regex(/^[a-f0-9]{64}$/),
    checkedAt: reportTimestamp,
    trackedFiles: fileCount,
    inspectedFiles: fileCount,
    omittedFiles: fileCount,
    omissions: z
      .strictObject({
        nonRegular: fileCount,
        excludedDirectory: fileCount,
        unsupportedText: fileCount,
        perFileLimit: fileCount,
        totalTextLimit: fileCount,
      })
      .optional(),
    dependencies: z.strictObject({
      outcome,
      lockfiles: z.array(path).max(32),
      packages: z.array(z.strictObject({ manifest: path, name: packageName, version })).max(4096),
    }),
    vulnerabilities: z.strictObject({
      outcome,
      dbUpdatedAt: reportTimestamp.nullable(),
      findings: z
        .array(
          z
            .strictObject({
              manifest: path,
              id: z.string().regex(/^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i),
              packageName,
              installedVersion: version,
              fixedVersion: version.nullable(),
              fixedVersions: z.array(version).min(2).max(12).optional(),
              severity: z.enum(['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
              summary: advisorySummary.optional(),
            })
            .refine(
              ({ fixedVersion, fixedVersions }) =>
                fixedVersions === undefined ||
                (fixedVersion === null && new Set(fixedVersions).size === fixedVersions.length),
            ),
        )
        .max(500),
    }),
    secrets: staticResult,
    configuration: staticResult,
  })
  .refine((value) => {
    const { dependencies, vulnerabilities } = value;
    const lockfiles = new Set(dependencies.lockfiles);

    return (
      value.omittedFiles === value.trackedFiles - value.inspectedFiles &&
      (!value.omissions ||
        Object.values(value.omissions).reduce((sum, files) => sum + files, 0) === value.omittedFiles) &&
      value.secrets.inspectedFiles <= value.inspectedFiles &&
      value.configuration.inspectedFiles <= value.inspectedFiles &&
      [value.secrets, value.configuration].every(
        ({ coverage }) =>
          !coverage ||
          (coverage.inScope + coverage.outOfScope + coverage.invalidName === value.inspectedFiles &&
            coverage.archiveOmitted <= value.omittedFiles),
      ) &&
      lockfiles.size === dependencies.lockfiles.length &&
      (hasResults(dependencies.outcome) || dependencies.packages.length === 0) &&
      dependencies.packages.every((item) => lockfiles.has(item.manifest)) &&
      (hasResults(vulnerabilities.outcome)
        ? vulnerabilities.dbUpdatedAt !== null &&
          vulnerabilities.findings.every((item) => lockfiles.has(item.manifest))
        : vulnerabilities.dbUpdatedAt === null && vulnerabilities.findings.length === 0)
    );
  });

const summary = z.strictObject({ scanId, commitUrl, state, createdAt: timestamp });
const listPage = z
  .strictObject({
    scans: z.array(summary).max(25),
    nextCursor: z.string().nullable(),
  })
  .refine(
    (page) =>
      new Set(page.scans.map((scan) => scan.scanId)).size === page.scans.length &&
      (page.scans.length > 0 || page.nextCursor === null),
  );
const detail = summary
  .extend({
    report: report.optional(),
    failureCode: failureCode.optional(),
    stage: stage.optional(),
    stageUpdatedAt: timestamp.optional(),
  })
  .refine((scan) => {
    if ((scan.stage && scan.state !== 'running') || (scan.stageUpdatedAt && !scan.stage)) {
      return false;
    }

    if (scan.failureCode) {
      return scan.state === 'failed' && !scan.report;
    }

    return (
      !scan.report ||
      (scan.report.commitUrl === scan.commitUrl && (scan.state === 'completed' || scan.state === 'partial'))
    );
  });
const createIntent = z.strictObject({ commitUrl, authorized: z.literal(true), idempotencyKey: scanId });
const receipt = z.strictObject({ scanId });
const cancellation = z.strictObject({ state: z.literal('cancelled') });

const lunaFindingId = z.string().regex(/^(?:advisory-[1-9]\d{0,2}|advisory-all)$/);
const lunaSourceId = z.string().regex(/^(?:advisory-[1-9]\d{0,2}|secret-[1-9]\d{0,2}|config-[1-9]\d{0,2})$/);
const lunaVersion = z.string().min(1).max(160);
const lunaBinding = { scanId, findingId: lunaFindingId, reportVersion: lunaVersion };
const lunaExplanation = z
  .array(
    z
      .string()
      .min(1)
      .max(2000)
      .refine((value) => value.trim().length > 0),
  )
  .min(1)
  .max(12);
const lunaCitations = z.array(z.array(lunaSourceId).min(1).max(20)).min(1).max(12).nullable().optional();
const lunaSelection = z
  .strictObject({
    totalFindings: z.int().nonnegative(),
    selectedFindings: z.int().nonnegative(),
    omittedFindings: z.int().nonnegative(),
  })
  .refine((value) => value.selectedFindings + value.omittedFindings === value.totalFindings);
const lunaContext = z.strictObject({
  ...lunaBinding,
  policyVersion: lunaVersion.nullable(),
  estimateMicros: z.int().nonnegative().nullable(),
  remainingMicros: z.int().nonnegative().nullable(),
  admission: z.enum(['unavailable', 'fits', 'insufficient', 'policy_fault', 'already-sent']),
  explanation: lunaExplanation.nullable(),
  citations: lunaCitations,
  findingCount: z.int().nonnegative().nullable().optional(),
  selection: lunaSelection.nullable().optional(),
});
const lunaIntent = z.strictObject({
  intent: z.literal('explicit'),
  reportVersion: lunaVersion,
  consent: z.strictObject({ accepted: z.literal(true), policyVersion: lunaVersion }),
});
const lunaReply = z.strictObject({
  ...lunaBinding,
  explanation: lunaExplanation,
  citations: lunaCitations,
  findingCount: z.int().nonnegative().nullable().optional(),
  selection: lunaSelection.nullable().optional(),
});

export type GitHubSourceReport = z.infer<typeof report>;
export type GitHubScan = z.infer<typeof detail>;
export type GitHubScanIntent = z.infer<typeof createIntent>;
export type GitHubLunaContext = z.infer<typeof lunaContext>;
export type GitHubLunaIntent = z.infer<typeof lunaIntent>;

export function isGitHubScanId(value: string): boolean {
  return scanId.safeParse(value).success;
}

const creationLimit = z.enum(['account-minute', 'account-active', 'github-active', 'capacity']);
export type GitHubCreationLimit = z.infer<typeof creationLimit>;

export class GitHubScanHttpError extends Error {
  constructor(
    readonly status: number,
    readonly generationFailure?: GitHubGenerationFailure,
    readonly retryAt: number | null = null,
    readonly creationLimit?: GitHubCreationLimit,
  ) {
    super('Запрос проверки GitHub не выполнен.');
  }
}

function creationRetryAt(headers: Headers): number | null {
  const value = headers.get('Retry-After');

  if (!value) {
    return null;
  }

  const now = Date.now();
  const isDelta = /^\d+$/.test(value);
  const deadline = isDelta ? now + Number(value) * 1000 : Date.parse(value);

  // Date.parse also accepts numbers and other strings that are not HTTP dates.
  if (!Number.isSafeInteger(deadline) || (!isDelta && new Date(deadline).toUTCString() !== value)) {
    return null;
  }

  return Math.max(now, deadline);
}

export function canRetryGitHubRead(error: unknown): boolean {
  return !(error instanceof GitHubScanHttpError) || error.status === 408 || error.status >= 500;
}

type Session = { subject: string; generation: number };

function lunaPath(id: string, findingId: string) {
  return `${ENDPOINT}/${scanId.parse(id)}/luna/${lunaFindingId.parse(findingId)}`;
}

function checkLunaCitations(
  findingId: string,
  explanation: string[] | null,
  citations: string[][] | null | undefined,
) {
  if (findingId === 'advisory-all' && explanation && !citations) {
    throw new Error('Получено объяснение полного отчёта без ссылок на находки.');
  }

  if (citations && citations.length !== (explanation?.length ?? 0)) {
    throw new Error('Получено объяснение с несовпадающим числом ссылок на находки.');
  }
}

function checkLunaCounts(
  findingId: string,
  findingCount: number | null | undefined,
  selection: { totalFindings: number; selectedFindings: number; omittedFindings: number } | null | undefined,
) {
  if (findingId !== 'advisory-all') {
    if (findingCount !== undefined || selection !== undefined) {
      throw new Error('Получены сведения о полном отчёте для одной находки.');
    }

    return;
  }

  if (typeof findingCount !== 'number' || !Number.isSafeInteger(findingCount) || findingCount < 0) {
    throw new Error('Получено объяснение полного отчёта без числа находок.');
  }

  if (selection && (selection.totalFindings !== findingCount || selection.selectedFindings > findingCount)) {
    throw new Error('Получены несогласованные сведения о выборке находок.');
  }
}

export function createGitHubScanTransport(session: Session, onUnauthorized?: () => void) {
  function isCurrent() {
    const current = scanSession();

    return current.subject === session.subject && current.generation === session.generation;
  }

  async function request(
    path: string,
    expectedStatus: number,
    callerSignal?: AbortSignal,
    body?: object,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<unknown> {
    if (!isCurrent()) {
      throw new DOMException('Сессия изменилась', 'AbortError');
    }

    const sessionAbort = new AbortController();
    const unsubscribe = subscribeScanSession(() => sessionAbort.abort());
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any(
      callerSignal ? [callerSignal, sessionAbort.signal, timeout] : [sessionAbort.signal, timeout],
    );
    try {
      signal.throwIfAborted();
      const response = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal,
        ...(body === undefined
          ? {}
          : {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }),
      });
      signal.throwIfAborted();

      if (response.status !== expectedStatus) {
        void response.body?.cancel().catch(() => undefined);

        if (response.status === 401 && isCurrent()) {
          onUnauthorized?.();
        }

        const generationFailure =
          body !== undefined && path.includes('/luna/')
            ? readGitHubGenerationFailure(response.headers)
            : undefined;
        const limited = response.status === 429 && path === ENDPOINT && body !== undefined;
        throw new GitHubScanHttpError(
          response.status,
          generationFailure,
          limited ? creationRetryAt(response.headers) : null,
          limited ? creationLimit.safeParse(response.headers.get('X-Scan-Limit')).data : undefined,
        );
      }

      const value: unknown = await response.json();
      signal.throwIfAborted();

      return value;
    } finally {
      unsubscribe();
    }
  }

  return {
    isCurrent,
    async list(next: string | null, signal: AbortSignal) {
      const previous = next === null ? null : parseScanListCursor(next);
      const search = next === null ? '' : `?${new URLSearchParams({ cursor: next })}`;
      const page = listPage.parse(await request(`${ENDPOINT}${search}`, 200, signal));

      if (page.nextCursor !== null) {
        const continuation = parseScanListCursor(page.nextCursor);

        if (previous && (continuation.bound !== previous.bound || continuation.last >= previous.last)) {
          throw new ScanListIdentityError();
        }
      }

      return page;
    },
    async get(id: string, signal: AbortSignal) {
      const scan = detail.parse(await request(`${ENDPOINT}/${scanId.parse(id)}`, 200, signal));

      if (scan.scanId !== id) {
        throw new Error('Получен ответ для другой проверки.');
      }

      return scan;
    },
    async create(intent: GitHubScanIntent, signal: AbortSignal) {
      return receipt.parse(await request(ENDPOINT, 202, signal, createIntent.parse(intent)));
    },
    async cancel(id: string, signal: AbortSignal) {
      return cancellation.parse(await request(`${ENDPOINT}/${scanId.parse(id)}/cancel`, 200, signal, {}));
    },
    async getLunaContext(id: string, findingId: string, signal: AbortSignal) {
      const context = lunaContext.parse(await request(lunaPath(id, findingId), 200, signal));

      if (context.scanId !== id || context.findingId !== findingId) {
        throw new Error('Получены условия Luna для другой находки.');
      }

      checkLunaCitations(findingId, context.explanation, context.citations);
      checkLunaCounts(findingId, context.findingCount, context.selection);

      return context;
    },
    async explainLuna(id: string, findingId: string, intent: GitHubLunaIntent, signal: AbortSignal) {
      const body = lunaIntent.parse(intent);
      const reply = lunaReply.parse(
        await request(lunaPath(id, findingId), 200, signal, body, LUNA_GENERATION_TIMEOUT_MS),
      );

      if (
        reply.scanId !== id ||
        reply.findingId !== findingId ||
        reply.reportVersion !== body.reportVersion
      ) {
        throw new Error('Получено объяснение Luna для другой находки или версии отчёта.');
      }

      checkLunaCitations(findingId, reply.explanation, reply.citations);
      checkLunaCounts(findingId, reply.findingCount, reply.selection);

      return reply;
    },
  };
}

export type GitHubScanTransport = ReturnType<typeof createGitHubScanTransport>;
