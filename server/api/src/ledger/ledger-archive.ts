import { isDeepStrictEqual } from 'node:util';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { CURRENT_DB_POLICY, type CveDbPolicy } from '../worker/cve-db-policy.mjs';
import { jsonBytes, omittedAdvisory } from '../worker/vuln-advisory.js';

export const MAX_ARCHIVE_REPORT_BYTES = 2_000_000;

// Checkpoints are measured together, but only the incoming part can be changed.
// The final report also reserves space for the receipt added at commit time.
export function fitArchiveAdvisories(
  report: ArchiveScanReport,
  limit: number,
  measure: (report: ArchiveScanReport) => number = jsonBytes,
) {
  let bytes = measure(report);

  if (bytes <= limit || report.vuln?.outcome !== 'checked') {
    return { report, bytes };
  }

  report = { ...report, vuln: { ...report.vuln, findings: report.vuln.findings.map((f) => ({ ...f })) } };

  if (report.vuln?.outcome === 'checked') {
    // Omit in reverse ID order without changing the order of the findings on disk.
    for (const finding of [...report.vuln.findings].sort((a, b) => (a.findingId < b.findingId ? 1 : -1))) {
      if (!finding.advisory) {
        continue;
      }

      finding.advisory = omittedAdvisory('report_budget');
      bytes = measure(report);

      if (bytes <= limit) {
        break;
      }
    }
  }

  return { report, bytes };
}

type VulnerabilityResult = ArchiveScanReport['vuln'];

function comparable(value: VulnerabilityResult, policy: CveDbPolicy) {
  if (!value || policy !== CURRENT_DB_POLICY) {
    return value;
  }

  const { dbPolicy, ...data } = value;
  void dbPolicy; // Each write fence independently reevaluates this receipt.

  return data;
}

export function sameArchiveVulnerabilities(
  previous: VulnerabilityResult,
  final: VulnerabilityResult,
  policy: CveDbPolicy,
) {
  let comparedFinal = final;

  if (previous?.outcome === 'checked' && final?.outcome === 'checked') {
    const omitted = omittedAdvisory('report_budget');
    comparedFinal = {
      ...final,
      findings: final.findings.map((finding, index) => {
        const prior = previous.findings[index];

        // Either serialization may have omitted optional metadata. Other changes
        // to an advisory or the underlying finding must still fail comparison.
        return prior?.advisory &&
          finding.advisory &&
          (isDeepStrictEqual(prior.advisory, omitted) || isDeepStrictEqual(finding.advisory, omitted))
          ? { ...finding, advisory: prior.advisory }
          : finding;
      }),
    };
  }

  return isDeepStrictEqual(comparable(previous, policy), comparable(comparedFinal, policy));
}
