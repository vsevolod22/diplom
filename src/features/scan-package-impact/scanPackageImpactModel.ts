import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { parseReleaseImages } from '@/features/release-verification/images';
import { isSavedScan } from '@/features/saved-report';
import { lookupSavedPackages, type PackageLookup, type PackageSource } from '@/features/saved-package-lookup';
import { type PackageQuery } from '@/features/saved-package-lookup/query';

export type PackageImage = { image: string; platform: string };
export type ImpactTarget = PackageImage & { line?: number; scanId?: string; hasHistory: boolean };
export type ImpactGroup = 'found' | 'absent' | 'unavailable';
export type ImpactRow = {
  target: ImpactTarget;
  lookup?: PackageLookup;
  canLink: boolean;
  checkedAt: string | null;
};
export type ImpactGroups = Record<ImpactGroup, ImpactRow[]>;

export const impactTargetKey = ({ image, platform }: PackageImage) => `${image} ${platform}`;

export function indexImpactHistory(scans: readonly ScanSummary[]) {
  const targets = new Map<string, ImpactTarget>();
  // Owner history is newest first. Active rows identify targets, but only the first terminal row can supply evidence.
  for (const scan of scans) {
    if (!scan.digest || !scan.platform || !scan.targetLabel.endsWith(`@${scan.digest}`)) {
      continue;
    }

    const parsed = parseReleaseImages(`${scan.targetLabel} ${scan.platform}`);

    if (parsed.kind !== 'lines' || parsed.lines.length !== 1) {
      continue;
    }

    const [line] = parsed.lines;

    if (line.kind !== 'valid' || line.image !== scan.targetLabel || line.platform !== scan.platform) {
      continue;
    }

    const { image, platform } = line;
    const key = impactTargetKey(line);
    const current = targets.get(key);
    const scanId = isSavedScan(scan) ? scan.scanId : undefined;

    if (!current || (!current.scanId && scanId)) {
      targets.set(key, { image, platform, hasHistory: true, scanId });
    }
  }

  return targets;
}

export async function checkImpactTargets(
  transport: ScanTransport,
  targets: readonly ImpactTarget[],
  query: PackageQuery,
  signal: AbortSignal,
): Promise<ImpactGroups> {
  const sources = collectSources(targets);
  const terminalReports = new Set<string>();
  const reportTransport: ScanTransport = {
    ...transport,
    async get(scanId, signal) {
      const status = await transport.get(scanId, signal);

      // Reuse the lookup's GET to distinguish a report without SBOM from a scan that has become active.
      if (isSavedScan(status)) {
        terminalReports.add(scanId);
      }

      return status;
    },
  };
  const ordered = sources.length ? await lookupSavedPackages(reportTransport, sources, query, signal) : [];
  const results = new Map(sources.map((source, index) => [impactTargetKey(source), ordered[index]]));

  return groupImpactResults(targets, results, terminalReports, query.version);
}

function collectSources(targets: readonly ImpactTarget[]) {
  const sources = new Map<string, PackageSource>();
  for (const target of targets) {
    const { scanId, image, platform } = target;

    if (scanId) {
      sources.set(impactTargetKey(target), { scanId, image, platform });
    }
  }

  return [...sources.values()];
}

// Read each source once, but preserve every original release line in the results.
function groupImpactResults(
  targets: readonly ImpactTarget[],
  results: ReadonlyMap<string, PackageLookup>,
  terminalReports: ReadonlySet<string>,
  version: string,
) {
  const groups: ImpactGroups = { found: [], absent: [], unavailable: [] };
  for (const target of targets) {
    const lookup = results.get(impactTargetKey(target));

    if (lookup?.kind === 'verified') {
      const group = lookup.versions.some((row) => row.version === version) ? 'found' : 'absent';
      groups[group].push({ target, lookup, canLink: true, checkedAt: lookup.checkedAt });
      continue;
    }

    // 'not-checked' is returned only after lookup has confirmed the GET's target identity.
    const canLink =
      lookup?.kind === 'unavailable' &&
      lookup.reason === 'not-checked' &&
      target.scanId !== undefined &&
      terminalReports.has(target.scanId);
    groups.unavailable.push({ target, lookup, canLink, checkedAt: null });
  }

  return groups;
}
