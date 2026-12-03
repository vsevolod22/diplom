import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { isSavedScan } from '@/features/saved-report';
import { validReleasePlatform, type ReleaseLine } from '@/features/release-verification/images';

type ReleaseResult =
  | Extract<ReleaseLine, { kind: 'invalid' }>
  | (Omit<Extract<ReleaseLine, { kind: 'valid' }>, 'kind'> & (
      | { kind: 'exact'; scanId: string }
      | { kind: 'other-platform'; platforms: string[] }
      | { kind: 'missing' }
    ));

type HistoryRow = Pick<ScanSummary, 'state' | 'scanId' | 'targetLabel' | 'digest' | 'platform'>;

export function matchReleaseImages(
  lines: readonly ReleaseLine[],
  scans: readonly HistoryRow[],
): ReleaseResult[] {
  const byImage = new Map<string, Map<string, string>>();
  for (const scan of scans) {
    if (!isSavedScan(scan) || !scan.digest || !scan.platform || !validReleasePlatform(scan.platform)) continue;
    // The owner list has no repository field. Its pinned label is built from the stored target;
    // a tag label cannot establish that identity, even when the separate digest happens to match.
    const pinned = pinnedPublicImage.safeParse(scan.targetLabel);
    if (!pinned.success || !pinned.data.endsWith(`@${scan.digest}`)) continue;
    const platforms = byImage.get(pinned.data) ?? new Map<string, string>();
    if (!platforms.has(scan.platform)) platforms.set(scan.platform, scan.scanId);
    byImage.set(pinned.data, platforms);
  }

  return lines.map((row) => {
    if (row.kind === 'invalid') return row;

    const platforms = byImage.get(row.image);
    const exact = platforms?.get(row.platform);
    if (exact !== undefined) return { ...row, kind: 'exact', scanId: exact };
    if (platforms) return { ...row, kind: 'other-platform', platforms: [...platforms.keys()].sort() };
    return { ...row, kind: 'missing' };
  });
}
