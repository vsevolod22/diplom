import type Database from 'better-sqlite3';
import { GITHUB_SCAN_SCOPE, type GitHubScanSummary } from '../github/github-report.js';
import {
  exactLocalTarget,
  localChecksAllowed,
  validLocalBinding,
  type LocalExecutionBinding,
} from '../oci/nginx-local-policy.js';
import type { CveDbPolicy } from '../worker/cve-db-policy.mjs';

export type PinnedTarget = {
  subject: string;
  idempotencyKey: string;
  registry: string;
  repository: string;
  digest: `sha256:${string}`;
  platform: string;
  fingerprint?: string;
  checks?: string;
  scope?: string;
  executionProfile?: LocalExecutionBinding;
  cvePolicy?: CveDbPolicy;
  imageTag?: string;
};
export type Job = {
  scanId: string;
  registry: string;
  repository: string;
  digest: string;
  platform: string;
  checks: string;
  scope: string;
  attempts: number;
  leaseToken?: string;
  executionProfile?: LocalExecutionBinding;
  cvePolicy?: CveDbPolicy;
};

export type LedgerQueries = Pick<Database.Database, 'prepare'>;
export type ScanIdentity = Pick<Job, 'registry' | 'repository' | 'digest' | 'platform'>;
export type ScanTargetRow = ScanIdentity & Pick<Job, 'checks' | 'scope'>;
export type ScanRow = ScanTargetRow & {
  id: string;
  fingerprint: string | null;
};
export type ScanSummaryRow = ScanIdentity &
  Pick<GitHubScanSummary, 'scanId' | 'state'> & {
    checks: string;
    createdAt: string | null;
    imageTag?: string | null;
  };
export type FailureCode = 'SCAN_FAILED' | 'SCAN_TIMEOUT' | 'SCAN_UNAVAILABLE';
const CHECK_ORDER = ['secret', 'sbom', 'vuln', 'config'] as const;
export type CheckName = (typeof CHECK_ORDER)[number];
export type LegacyCheck = Exclude<CheckName, 'config'>;

const IMAGE_TAG = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;

export const canonicalChecks = (value: string): CheckName[] | null => {
  try {
    const parsed: unknown = JSON.parse(value);

    if (
      !Array.isArray(parsed) ||
      parsed.length < 1 ||
      parsed.length > CHECK_ORDER.length ||
      parsed.some((check) => !CHECK_ORDER.includes(check)) ||
      JSON.stringify(parsed) !== value ||
      parsed.some(
        (check, index) => index > 0 && CHECK_ORDER.indexOf(parsed[index - 1]) >= CHECK_ORDER.indexOf(check),
      )
    ) {
      return null;
    }

    return parsed as CheckName[];
  } catch {
    return null;
  }
};

export function validateImageTarget(target: PinnedTarget): void {
  const missingIdentity = !target.subject || !target.idempotencyKey || !target.registry || !target.repository;

  if (missingIdentity || target.scope === GITHUB_SCAN_SCOPE) {
    throw new TypeError('Invalid pinned target');
  }

  const validDigest = /^sha256:[a-f0-9]{64}$/.test(target.digest);
  const validPlatform = /^linux\/[a-z0-9]+(?:\/[a-z0-9]+)?$/.test(target.platform);
  const validFingerprint = target.fingerprint === undefined || /^[a-f0-9]{64}$/.test(target.fingerprint);
  const validTag = target.imageTag === undefined || IMAGE_TAG.test(target.imageTag);
  const validTarget = validDigest && validPlatform && validFingerprint && validTag;

  if (!validTarget) {
    throw new TypeError('Invalid pinned target');
  }

  if (target.executionProfile === undefined) {
    return;
  }

  const validBinding = validLocalBinding(target.executionProfile) && exactLocalTarget(target);
  const allowedChecks = localChecksAllowed(canonicalChecks(target.checks ?? '') ?? []);
  const canExecuteLocally = validBinding && allowedChecks && target.scope === 'image';

  if (!canExecuteLocally) {
    throw new TypeError('Invalid execution binding');
  }
}

export function storedImageTag(value: unknown): string | undefined {
  return typeof value === 'string' && IMAGE_TAG.test(value) ? value : undefined;
}
