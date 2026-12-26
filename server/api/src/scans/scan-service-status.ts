import type { ScanLedger, ScanStatusSnapshot } from '../ledger/ledger.js';
import type { Identity } from '../security/identity.js';
import { archiveCoverage, configCoverage, pageCoverage } from './scan-check-coverage.js';
import { archiveStatus, imageStatus } from './scan-status.js';

// Run inside the owner's readStatusSnapshot, using its validated archive and
// the same ledger for the remaining coverage and execution profile reads.
export function projectScanStatus(
  ledger: ScanLedger,
  identity: Identity,
  scanId: string,
  { scan, createdAt, checks, progress, config, archive }: ScanStatusSnapshot,
  findingReviewsEnabled: () => boolean,
) {
  const analystReviewAvailable = scan.state === 'completed' && findingReviewsEnabled();
  const context = { scanId, scan, createdAt, checks, progress, config, analystReviewAvailable };
  const configStatus = configCoverage(config);

  if (archive) {
    const perCheck = archiveCoverage(checks, archive, configStatus);
    const executionProfile = ledger.executionProfile(scanId);

    return archiveStatus(context, archive, perCheck, executionProfile);
  }

  const sbom = pageCoverage({ kind: 'sbom', page: ledger.sbom(scanId, identity.subject) });
  const secret = ledger.result(scanId, identity.subject);
  const vuln = checks.includes('vuln') ? ledger.vuln(scanId, identity.subject, 0, 1) : undefined;

  return imageStatus(context, {
    secret: secret ?? null,
    sbom,
    vuln: pageCoverage({ kind: 'vuln', page: vuln }),
    config: configStatus,
  });
}
