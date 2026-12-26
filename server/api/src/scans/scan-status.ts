import type { ScanLedger, ScanStatusSnapshot } from '../ledger/ledger.js';
import { localReceiptMatches, type LocalExecutionBinding } from '../oci/nginx-local-policy.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import type { archiveCoverage, configCoverage, pageCoverage } from './scan-check-coverage.js';
import { pinnedImageReference } from './scan-names.js';

type StatusContext = Omit<ScanStatusSnapshot, 'archive'> & {
  scanId: string;
  analystReviewAvailable: boolean;
};

function statusFields({ scanId, scan, createdAt, analystReviewAvailable, progress }: StatusContext) {
  const reviewAvailability = analystReviewAvailable ? { analystReviewAvailable } : {};

  return {
    scanId,
    ...scan,
    ...(createdAt ? { createdAt } : {}),
    ...reviewAvailability,
    ...(progress ? { progress } : {}),
  };
}

export function archiveStatus(
  context: StatusContext,
  archive: ArchiveScanReport,
  perCheck: ReturnType<typeof archiveCoverage>,
  executionProfile: LocalExecutionBinding | undefined,
) {
  const { checks, config } = context;
  const { receipt, scannerVersion } = archive;
  const qualified = !!executionProfile && localReceiptMatches(receipt, scannerVersion);

  return {
    ...statusFields(context),
    imageReference: pinnedImageReference(receipt),
    checks,
    perCheck,
    ...(config ? { config } : {}),
    result: checks.length === 1 ? perCheck[checks[0]] : null,
    imageProfile: {
      version: receipt.profileVersion,
      configDigest: receipt.configDigest,
      resourcePolicyVersion: receipt.resourcePolicyVersion,
      qualified,
    },
    ...(qualified ? { executedQualification: executionProfile } : {}),
    coverage: 'image',
    checkedIsNotSafe: true,
  };
}

type ImageCoverage = {
  secret: NonNullable<ReturnType<ScanLedger['result']>> | null;
  sbom: ReturnType<typeof pageCoverage>;
  vuln: ReturnType<typeof pageCoverage>;
  config: ReturnType<typeof configCoverage>;
};

export function imageStatus(context: StatusContext, coverage: ImageCoverage) {
  const { checks, config } = context;
  const perCheck = Object.fromEntries(checks.map((check) => [check, coverage[check]]));
  const check = checks.length === 1 ? checks[0] : undefined;

  return {
    ...statusFields(context),
    ...(config ? { config } : {}),
    ...(checks.length ? { checks, perCheck } : {}),
    ...(check ? { check } : {}),
    result: checks.length === 1 ? perCheck[checks[0]] : null,
  };
}
