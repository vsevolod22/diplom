import {
  collectSummarySources,
  verifiedSummarySources,
  type SummaryReply,
  type SummarySource,
} from '@/shared/api/scans/llmSummaryClient';
import { isCveId } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { ScanStatus, ScanTransport, VulnFinding } from '@/shared/api/scans/scanTransport';

export type SavedSummaryEvidence = {
  reply: SummaryReply;
  citedCves: ReadonlyMap<string, VulnFinding>;
};

export async function collectSavedSummarySources(
  transport: ScanTransport,
  status: ScanStatus,
  reply: SummaryReply,
  signal: AbortSignal,
) {
  const citedIds = new Set(reply.hypotheses.flatMap(({ citations }) => citations));
  const citedCves = new Map<string, VulnFinding>();
  // Retain typed rows from the existing citation validation read. Legacy facts have no CVE field.
  const sources = await collectSummarySources(
    {
      ...transport,
      async vuln(...args) {
        const page = await transport.vuln(...args);

        if (page.outcome === 'checked') {
          for (const row of page.findings) {
            if (
              citedIds.has(row.findingId) &&
              /^vuln-[a-f0-9]{64}$/.test(row.findingId) &&
              isCveId(row.cveId)
            ) {
              citedCves.set(row.findingId, row);
            }
          }
        }

        return page;
      },
    },
    status,
    signal,
  );
  const verified = verifiedSummarySources(reply, sources);
  for (const source of verified) {
    const row = citedCves.get(source.findingId);

    if (row && !matchesSummaryCitation(row, source)) {
      citedCves.delete(source.findingId);
    }
  }

  return { sources: verified, citedCves };
}

function matchesSummaryCitation(row: VulnFinding, source: SummarySource) {
  if (source.check !== 'vuln') {
    return false;
  }

  const fact = source.finding;

  return (
    !fact ||
    (fact.check === 'vuln' &&
      fact.findingId === row.findingId &&
      fact.cveId === row.cveId &&
      fact.ecosystem === row.ecosystem &&
      fact.provenanceRef === row.provenanceRef &&
      fact.fixedVersionReported === (row.fixedVersion !== null) &&
      (fact.packageName === undefined || fact.packageName === row.packageName) &&
      (fact.installedVersion === undefined || fact.installedVersion === row.installedVersion) &&
      (fact.fixedVersion === undefined || fact.fixedVersion === row.fixedVersion))
  );
}

export function sameSummaryFinding(row: VulnFinding, cited: VulnFinding) {
  // Both endpoints decode the same finding schema; the ID alone doesn't bind versions or assessments.
  return JSON.stringify(row) === JSON.stringify(cited);
}
