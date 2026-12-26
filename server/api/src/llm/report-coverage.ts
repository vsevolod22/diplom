import { validateDbEvidence, CURRENT_DB_POLICY } from '../worker/cve-db-evidence.js';
import {
  contextLimit,
  invalidReport,
  match,
  MAX_CHECK_ROWS,
  nullableEnum,
  record,
  type PageCheck,
} from './report-validation.js';

const reasons = [
  'SCAN_FAILED',
  'SCAN_TIMEOUT',
  'SCAN_UNAVAILABLE',
  'DB_UNAVAILABLE',
  'OS_EOL',
  'OS_UNKNOWN',
  'SBOM_INVENTORY_UNKNOWN',
  'NODE_INVENTORY_ABSENT',
  'NODE_INVENTORY_UNKNOWN',
  'OS_UNSUPPORTED',
  'CHECK_DISABLED',
  'INVALID_CHECK_FLAG',
  'INVALID_RESOURCE_POLICY',
  'OCI_IDENTITY_REJECTED',
  'CONFIG_LIMIT_EXCEEDED',
  'INVALID_CONFIG',
  'USER_NOT_RESOLVABLE',
  'RULE_NOT_IMPLEMENTED',
  'SOURCE_NOT_PROVIDED',
  'SOURCE_ANALYZER_UNSUPPORTED',
];

export type Coverage = Record<string, unknown> & {
  outcome: string;
  findingCount?: number | null;
  componentCount?: number;
};

function count(v: unknown): number {
  if (!Number.isSafeInteger(v) || (v as number) < 0) {
    return invalidReport();
  }

  if ((v as number) > MAX_CHECK_ROWS) {
    return contextLimit();
  }

  return v as number;
}

function basicCoverage(v: unknown): Coverage {
  const item = record(v);
  const outcome = nullableEnum(item.outcome, ['checked', 'failed', 'unsupported', 'skipped']);

  if (!outcome || (item.coverage !== undefined && item.coverage !== 'image')) {
    return invalidReport();
  }

  const result: Coverage = {
    outcome,
    scope: 'image',
    reason: nullableEnum(item.reason, reasons),
    errorCode: nullableEnum(item.errorCode, reasons),
  };

  if (item.findingCount !== undefined) {
    result.findingCount = item.findingCount === null ? null : count(item.findingCount);
  }

  if (item.componentCount !== undefined) {
    result.componentCount = count(item.componentCount);
  }

  if (item.scannerVersion !== undefined) {
    result.scannerVersion =
      item.scannerVersion === null ? null : match(item.scannerVersion, /^\d+\.\d+\.\d+$/);
  }

  if (item.checkedAt !== undefined) {
    result.checkedAt = match(item.checkedAt, /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+Z)?$/);
  }

  return result;
}

function databaseCoverage(value: unknown) {
  if (value === undefined || value === null) {
    return { outcome: 'unknown', reason: 'NOT_REPORTED' };
  }

  const db = record(value);

  if (db.envelopeVersion !== 1 || db.schemaVersion !== 2 || db.signer !== 'local-db-operator-v1') {
    return invalidReport();
  }

  const manifestDigest = match(db.manifestDigest, /^sha256:[a-f0-9]{64}$/);

  if (db.source !== `ghcr.io/aquasecurity/trivy-db@${manifestDigest}`) {
    return invalidReport();
  }

  return {
    envelopeVersion: 1,
    schemaVersion: 2,
    signer: 'local-db-operator-v1',
    manifestDigest,
    artifactSha256: match(db.artifactSha256, /^[a-f0-9]{64}$/),
    metadataSha256: match(db.metadataSha256, /^[a-f0-9]{64}$/),
    dbSha256: match(db.dbSha256, /^[a-f0-9]{64}$/),
    updatedAt: match(db.updatedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z$/),
    downloadedAt: match(db.downloadedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z$/),
    nextUpdate: match(db.nextUpdate, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z$/),
  };
}

export function reportCoverage(value: unknown, sbomInventory = false): Coverage {
  const item = record(value);
  const safe = basicCoverage(item);
  for (const key of ['os', 'node']) {
    safe[key] =
      item[key] === undefined || (sbomInventory && key === 'os')
        ? { outcome: 'unknown', reason: 'NOT_REPORTED' }
        : basicCoverage(item[key]);
  }

  safe.db = databaseCoverage(item.db);

  if (item.resultContractVersion !== undefined) {
    if (item.resultContractVersion !== 2) {
      return invalidReport();
    }

    validateDbEvidence(
      { db: item.db, checkedAt: item.workerCheckedAt, dbPolicy: item.dbPolicy },
      CURRENT_DB_POLICY,
    );
    const receipt = record(item.dbPolicy);
    safe.dbPolicy = {
      version: receipt.version,
      policy: receipt.policy,
      evaluatedAt: receipt.evaluatedAt,
      status: receipt.status,
      warnings: receipt.warnings,
    };
  }

  return safe;
}

export function rowCount(check: PageCheck, coverage: Coverage) {
  return check === 'sbom' ? coverage.componentCount : coverage.findingCount;
}

export function validatePageCoverage(
  check: PageCheck,
  current: Coverage,
  expected: Coverage,
  firstCoverage: string | undefined,
): string {
  // Nonchecked archive pages may omit metadata supplied by the status.
  if (current.outcome !== 'checked') {
    for (const key of ['scannerVersion', 'checkedAt']) {
      if (current[key] === undefined && expected[key] !== undefined) {
        current[key] = expected[key];
      }
    }

    // Unknown counts stay distinct from verified zeroes.
    if (current.findingCount === null && expected.findingCount === undefined) {
      delete current.findingCount;
    }
  }

  const projected = JSON.stringify(current);

  if (firstCoverage !== undefined && firstCoverage !== projected) {
    return invalidReport();
  }

  if (
    current.outcome !== expected.outcome ||
    current.reason !== expected.reason ||
    current.errorCode !== expected.errorCode ||
    current.scannerVersion !== expected.scannerVersion ||
    current.checkedAt !== expected.checkedAt ||
    JSON.stringify([current.os, current.node, current.db, current.dbPolicy]) !==
      JSON.stringify([expected.os, expected.node, expected.db, expected.dbPolicy]) ||
    rowCount(check, current) !== rowCount(check, expected)
  ) {
    return invalidReport();
  }

  return projected;
}
