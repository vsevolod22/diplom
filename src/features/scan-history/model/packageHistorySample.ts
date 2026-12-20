import {
  PACKAGE_LOOKUP_LIMIT,
  type PackageLookup,
  type PackageSource,
} from '@/features/saved-package-lookup';
import type { SbomRow } from '@/features/saved-report';
import type { TimelineEntry } from './scanTimeline';

export type SampleEntry = { entry: TimelineEntry; source: PackageSource };
export type PackageRecord = SampleEntry & { lookup: PackageLookup; exact: SbomRow | undefined };

export function selectPackageHistorySample(
  entries: readonly TimelineEntry[],
  repository: string,
  platform: string,
) {
  const seen = new Set<string>();
  const sample: SampleEntry[] = [];
  // Entries are newest first. Select the representative before inspecting any report.
  for (const entry of entries) {
    if (seen.has(entry.digest)) {
      continue;
    }

    seen.add(entry.digest);
    sample.push({
      entry,
      source: { scanId: entry.scanId, image: `${repository}@${entry.digest}`, platform },
    });

    if (sample.length === PACKAGE_LOOKUP_LIMIT) {
      break;
    }
  }

  return sample.reverse();
}

export function buildPackageHistoryRows(
  sample: readonly SampleEntry[],
  lookups: readonly PackageLookup[],
  requestedVersion: string,
): PackageRecord[] {
  return sample.map((item, index) => {
    const lookup = lookups[index];
    const exact =
      lookup.kind === 'verified'
        ? lookup.versions.find(({ version }) => version === requestedVersion)
        : undefined;

    return { ...item, lookup, exact };
  });
}
