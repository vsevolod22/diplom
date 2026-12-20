import type { SbomRow } from './model/types';
import { reportEcosystem } from '@/shared/api/scans/publicImageProfile';
import { isComparisonFindingId } from '@/shared/api/scans/scanTransport';

const prefix = '#scan-evidence?';

export type ScanReportEvidence = { kind: 'vuln'; findingId: string } | { kind: 'sbom'; row: SbomRow };

export function scanReportEvidenceHash(evidence: ScanReportEvidence) {
  const params = new URLSearchParams(
    evidence.kind === 'vuln'
      ? { kind: 'vuln', id: evidence.findingId }
      : {
          kind: 'sbom',
          ecosystem: evidence.row.ecosystem,
          name: evidence.row.name,
          version: evidence.row.version,
        },
  );

  return `${prefix}${params}`;
}

// undefined leaves the ordinary report alone; null identifies a malformed evidence link.
export function parseScanReportEvidence(hash: string): ScanReportEvidence | null | undefined {
  if (!hash.startsWith(prefix)) {
    return undefined;
  }

  if (hash.length > 3000) {
    return null;
  }

  const params = new URLSearchParams(hash.slice(prefix.length));

  if (params.get('kind') === 'vuln' && params.size === 2) {
    const findingId = params.get('id');

    if (findingId && isComparisonFindingId(findingId)) {
      return { kind: 'vuln', findingId };
    }
  }

  if (params.get('kind') === 'sbom' && params.size === 4) {
    const ecosystem = reportEcosystem.safeParse(params.get('ecosystem'));
    const name = params.get('name');
    const version = params.get('version');

    if (ecosystem.success && name && name.length <= 128 && version && version.length <= 80) {
      return { kind: 'sbom', row: { ecosystem: ecosystem.data, name, version } };
    }
  }

  return null;
}
