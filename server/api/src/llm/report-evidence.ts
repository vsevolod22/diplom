import { validateConfigReport, type ReportTarget } from '../image-config/report-contract.js';
import { reportCoverage, rowCount, validatePageCoverage, type Coverage } from './report-coverage.js';
import { ReportFindings, type FindingSelection } from './report-findings.js';
import {
  contextLimit,
  invalidReport,
  MAX_CHECK_ROWS,
  reportChecks,
  type Check,
  type PageCheck,
  type ReportStatus,
} from './report-validation.js';

const PAGE_SIZE = 100;
const LAST_PAGE_INDEX = 10;
type ReadPage = (check: PageCheck, cursor: string, limit: string) => Record<string, unknown>;

function collectConfig(source: ReportStatus, expected: Coverage, findings: ReportFindings): Coverage {
  const { status, digest, platform } = source;
  const config = validateConfigReport(status.config, { digest, platform }, true);

  if (config.config.outcome !== expected.outcome || config.findings.length !== expected.findingCount) {
    return invalidReport();
  }

  const coverage = {
    ...expected,
    history: config.history,
    dockerfile: config.dockerfile,
    iac: config.iac,
    rules: config.rules,
    checksVersion: config.checksVersion,
    resourcePolicyVersion: config.resourcePolicyVersion,
    supportedRuleIds: config.supportedRuleIds,
    completedRuleIds: config.completedRuleIds,
  };
  for (const finding of config.findings) {
    findings.addConfig(finding);
  }

  return coverage;
}

function pageEntries(
  check: PageCheck,
  page: Record<string, unknown>,
  current: Coverage,
  target: ReportTarget,
): unknown[] {
  if (
    check !== 'secret' &&
    ((page.image !== undefined &&
      (typeof page.image !== 'string' ||
        !page.image.endsWith(`@${target.digest}`) ||
        (current.outcome === 'checked' && page.platform !== target.platform))) ||
      (page.platform !== undefined && page.platform !== target.platform))
  ) {
    return invalidReport();
  }

  const entries = check === 'sbom' ? page.components : page.findings;

  if (
    !Array.isArray(entries) ||
    entries.length > PAGE_SIZE ||
    (current.outcome !== 'checked' && entries.length)
  ) {
    return invalidReport();
  }

  return entries;
}

function collectPages(
  check: PageCheck,
  expected: Coverage,
  target: ReportTarget,
  readPage: ReadPage,
  findings: ReportFindings,
) {
  let cursor = 0;
  let firstCoverage: string | undefined;
  for (let pageIndex = 0; pageIndex <= LAST_PAGE_INDEX; pageIndex++) {
    const page = readPage(check, String(cursor), String(PAGE_SIZE));
    const current = reportCoverage(check === 'secret' ? page.coverage : page, check === 'sbom');
    firstCoverage = validatePageCoverage(check, current, expected, firstCoverage);
    const entries = pageEntries(check, page, current, target);

    if (check !== 'sbom') {
      for (const entry of entries) {
        findings.addRow(check, entry);
      }
    }

    // Every accepted cursor is the exact count of rows already consumed.
    const total = cursor + entries.length;

    if (total > MAX_CHECK_ROWS) {
      return contextLimit();
    }

    const next = page.nextCursor;

    if (next === null) {
      if (current.outcome === 'checked' && total !== rowCount(check, current)) {
        return invalidReport();
      }

      return;
    }

    if (!Number.isSafeInteger(next) || next !== total || !entries.length || pageIndex === LAST_PAGE_INDEX) {
      return invalidReport();
    }

    cursor = next;
  }
}

export function collectReportEvidence(
  source: ReportStatus,
  readPage: ReadPage,
  selection?: FindingSelection,
) {
  const coverage = {} as Record<Check, Coverage>;
  const findings = new ReportFindings(source.publicProfile, selection);
  for (const check of reportChecks) {
    if (!source.requestedChecks.includes(check)) {
      coverage[check] = { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' };
      continue;
    }

    if (source.perCheck[check] === null) {
      coverage[check] = { outcome: 'unknown', reason: 'NO_RESULT' };
      continue;
    }

    const expected = reportCoverage(source.perCheck[check]);

    if (check === 'config') {
      coverage.config = collectConfig(source, expected, findings);
    } else {
      coverage[check] = expected;
      collectPages(check, expected, source, readPage, findings);
    }
  }

  return { coverage, findings: findings.sorted() };
}

export type ReportEvidence = ReturnType<typeof collectReportEvidence>;
