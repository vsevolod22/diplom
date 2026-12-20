import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { isSavedScan } from '@/features/saved-report/target';

type TimelineCheck = {
  scanId: string;
  state: ScanSummary['state'];
  digest: string;
  imageTag?: string;
  date: { iso: string; kind: 'created' | 'checked' } | null;
};
export type TimelineEntry = TimelineCheck & {
  olderBuild?: TimelineCheck;
  olderRepeat?: TimelineCheck;
};

function scanDate(scan: ScanSummary, demo: boolean): TimelineCheck['date'] {
  if (scan.createdAt && Number.isFinite(Date.parse(scan.createdAt))) {
    return { iso: scan.createdAt, kind: 'created' };
  }

  if (!demo) {
    return null;
  }

  // The fixture may provide check times rather than an intake time.
  const iso = Object.values(scan.perCheck ?? {}).reduce<string | undefined>((latest, check) => {
    const checkedAt = check?.checkedAt;

    if (!checkedAt || !Number.isFinite(Date.parse(checkedAt))) {
      return latest;
    }

    return !latest || Date.parse(checkedAt) > Date.parse(latest) ? checkedAt : latest;
  }, undefined);

  return iso ? { iso, kind: 'checked' } : null;
}

export function groupTimeline(scans: readonly ScanSummary[], demo: boolean) {
  const repositories = new Map<string, Map<string, TimelineCheck[]>>();
  let unverified = 0;
  for (const scan of scans) {
    if (!isSavedScan(scan)) {
      continue;
    }

    const pinned = pinnedPublicImage.safeParse(demo ? scan.imageReference : scan.targetLabel);

    if (!pinned.success || !scan.platform || !scan.digest || !pinned.data.endsWith(`@${scan.digest}`)) {
      unverified++;
      continue;
    }

    const repository = pinned.data.slice(0, -scan.digest.length - 1);
    const platforms = repositories.get(repository) ?? new Map<string, TimelineCheck[]>();
    const checks = platforms.get(scan.platform) ?? [];
    checks.push({
      scanId: scan.scanId,
      state: scan.state,
      digest: scan.digest,
      imageTag: scan.imageTag,
      date: scanDate(scan, demo),
    });
    platforms.set(scan.platform, checks);
    repositories.set(repository, platforms);
  }

  return { repositories, unverified };
}

export function timelineEntries(checks: readonly TimelineCheck[], demo: boolean) {
  // Live pages are already ordered newest first by ledger intake, even when dates are missing or equal.
  const dateOrder = (check: TimelineCheck) => (check.date ? Date.parse(check.date.iso) : -Infinity);
  const ordered = demo ? [...checks].sort((a, b) => dateOrder(b) - dateOrder(a) || 0) : checks;
  const olderByDigest = new Map<string, TimelineCheck>();
  const entries: TimelineEntry[] = [];
  for (let i = ordered.length - 1; i >= 0; i--) {
    const check = ordered[i];
    const older = ordered[i + 1];
    entries.push({
      ...check,
      olderBuild: older?.digest !== check.digest ? older : undefined,
      olderRepeat: olderByDigest.get(check.digest),
    });
    olderByDigest.set(check.digest, check);
  }

  return { entries: entries.reverse(), builds: olderByDigest.size };
}
