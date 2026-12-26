import type { ArchiveBinding } from '../oci/archive-identity.js';
import type { ArchiveReceipt, prepareNginxArchive } from '../oci/bounded-image-archive.js';
import type { ImageFailureDetail } from '../oci/image-failure.js';
import type { DbPolicyReceipt } from './cve-db-policy.mjs';
import type { ImageSbom } from './cyclonedx-components.js';
import { publicOs } from './public-image-evidence.js';
import type { SecretFinding } from './secret-findings.js';
import type { VerifiedDbIdentity } from './vuln-db-bundle.js';
import { parseVulnFindings, type VulnFinding } from './vuln-findings.js';

export type Failure = {
  outcome: 'failed';
  reason: 'SCAN_FAILED' | 'SCAN_TIMEOUT' | 'DB_UNAVAILABLE';
  failureDetail?: ImageFailureDetail;
};
type Unsupported = {
  outcome: 'unsupported';
  reason: 'OS_EOL' | 'OS_UNKNOWN' | 'NODE_INVENTORY_ABSENT' | 'NODE_INVENTORY_UNKNOWN';
};
export type ArchiveScanReport = {
  receipt: ArchiveReceipt;
  scannerVersion: '0.69.3';
  checkedAt: number;
  metrics: Awaited<ReturnType<typeof prepareNginxArchive>>['metrics'] & { scratchPeak: number };
  secret?: { outcome: 'checked'; findings: SecretFinding[] } | Failure;
  sbom?:
    | { outcome: 'checked'; sbom: ImageSbom }
    | { outcome: 'unsupported'; reason: 'SBOM_INVENTORY_UNKNOWN' }
    | Failure;
  vuln?:
    | {
        outcome: 'checked';
        findings: VulnFinding[];
        db: Readonly<VerifiedDbIdentity>;
        os: { outcome: 'checked' };
        node: { outcome: 'checked' } | Unsupported;
        dbPolicy?: DbPolicyReceipt;
      }
    | ((Failure | Unsupported) & {
        db?: Readonly<VerifiedDbIdentity>;
        os?: Unsupported;
        node?: Unsupported;
        dbPolicy?: DbPolicyReceipt;
      });
};

export type ArchiveOs = { Family?: string; Name?: string; EOSL?: boolean };
type VulnOutcome = NonNullable<ArchiveScanReport['vuln']>;

export function publicVulnOutcome(
  os: ArchiveOs | undefined,
  raw: Record<string, unknown>,
  targetImage: string,
  binding: ArchiveBinding,
  db: Readonly<VerifiedDbIdentity>,
): VulnOutcome {
  const evidence = publicOs(os);
  // Missing/unknown OS is explicitly not a checked zero; no language
  // inventory absence is inferred from a tag or an omitted analyzer.
  const nodeUnknown: Unsupported = { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' };

  if (!evidence) {
    return {
      outcome: 'unsupported',
      reason: 'OS_UNKNOWN',
      db,
      os: { outcome: 'unsupported', reason: 'OS_UNKNOWN' },
      node: nodeUnknown,
    };
  }

  // Public reports still require valid findings and inventory data for EOL systems.
  const findings = parseVulnFindings(raw, targetImage, 'linux/amd64', binding);
  const results = raw.Results as Array<{ Type?: string; Packages?: unknown[] }>;
  const node = results.some(
    (result) =>
      ['node-pkg', 'npm', 'yarn', 'pnpm'].includes(result.Type ?? '') && (result.Packages?.length ?? 0) > 0,
  );
  const nodeCoverage = node ? { outcome: 'checked' as const } : nodeUnknown;

  if (evidence.eol) {
    return {
      outcome: 'unsupported',
      reason: 'OS_EOL',
      db,
      os: { outcome: 'unsupported', reason: 'OS_EOL' },
      node: nodeUnknown,
    };
  }

  return { outcome: 'checked', findings, db, os: { outcome: 'checked' }, node: nodeCoverage };
}

export function nginxVulnOutcome(
  os: ArchiveOs | undefined,
  raw: Record<string, unknown>,
  targetImage: string,
  binding: ArchiveBinding,
  dbBefore: Readonly<VerifiedDbIdentity> | undefined,
  dbAfter: Readonly<VerifiedDbIdentity>,
): VulnOutcome {
  if (
    !os ||
    Array.isArray(os) ||
    os.Family !== 'alpine' ||
    typeof os.Name !== 'string' ||
    !/^3\.[0-9]+\.[0-9]+$/.test(os.Name) ||
    (os.EOSL !== undefined && typeof os.EOSL !== 'boolean')
  ) {
    throw new Error('Invalid OS evidence');
  }

  // Pinned Trivy 0.69.3 omits false EOSL; only a validated true is EOL evidence.
  // Missing/unknown/malformed required OS evidence is failed, not unsupported.
  if (os.EOSL === true) {
    const reason = 'OS_EOL';

    return {
      outcome: 'unsupported',
      reason,
      db: dbBefore,
      os: { outcome: 'unsupported', reason },
      node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_ABSENT' },
    };
  }

  const findings = parseVulnFindings(raw, targetImage, 'linux/amd64', binding);
  const results = raw.Results as Array<{ Type?: string; Packages?: unknown[] }>;
  const node = results.some(
    (result) => result.Type === 'node-pkg' && result.Packages && result.Packages.length > 0,
  );

  return {
    outcome: 'checked',
    findings,
    db: dbAfter,
    os: { outcome: 'checked' },
    node: node ? { outcome: 'checked' } : { outcome: 'unsupported', reason: 'NODE_INVENTORY_ABSENT' },
  };
}
