import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { isSavedScan } from './scanComparison';

export const MAX_RELEASE_LINES = 10;
export const MAX_RELEASE_INPUT_LENGTH = 4096;

const platformPattern = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?$/;

type ReleaseLine = { line: number; text: string } & (
  | { kind: 'valid'; image: string; platform: string }
  | { kind: 'invalid'; reason: 'format' | 'image' | 'platform' }
);

type ReleaseInput =
  | { kind: 'empty' | 'too-long' | 'too-many-lines' }
  | { kind: 'lines'; lines: ReleaseLine[] };

type ReleaseResult =
  | Extract<ReleaseLine, { kind: 'invalid' }>
  | (Omit<Extract<ReleaseLine, { kind: 'valid' }>, 'kind'> & (
      | { kind: 'exact'; scanId: string }
      | { kind: 'other-platform'; platforms: string[] }
      | { kind: 'missing' }
    ));

type HistoryRow = Pick<ScanSummary, 'state' | 'scanId' | 'targetLabel' | 'digest' | 'platform'>;

function validPlatform(value: string) {
  return value.length <= 80 && platformPattern.test(value);
}

export function parseReleaseImages(input: string): ReleaseInput {
  if (input.length > MAX_RELEASE_INPUT_LENGTH) return { kind: 'too-long' };

  const lines: ReleaseLine[] = [];
  for (const [index, raw] of input.split(/\r\n|\n|\r/).entries()) {
    const text = raw.trim();
    if (!text) continue;
    if (lines.length === MAX_RELEASE_LINES) return { kind: 'too-many-lines' };

    const fields = text.split(/[ \t]+/);
    const [image, platform] = fields;
    const row = { line: index + 1, text };
    if (fields.length !== 2) lines.push({ ...row, kind: 'invalid', reason: 'format' });
    else if (!pinnedPublicImage.safeParse(image).success)
      lines.push({ ...row, kind: 'invalid', reason: 'image' });
    else if (!validPlatform(platform)) lines.push({ ...row, kind: 'invalid', reason: 'platform' });
    else lines.push({ ...row, kind: 'valid', image, platform });
  }
  return lines.length ? { kind: 'lines', lines } : { kind: 'empty' };
}

export function matchReleaseImages(
  lines: readonly ReleaseLine[],
  scans: readonly HistoryRow[],
): ReleaseResult[] {
  const byImage = new Map<string, Map<string, string>>();
  for (const scan of scans) {
    if (!isSavedScan(scan) || !scan.digest || !scan.platform || !validPlatform(scan.platform)) continue;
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
