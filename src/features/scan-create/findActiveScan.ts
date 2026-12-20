import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import {
  scanChecks,
  type ScanCheck,
  type ScanStatus,
  type ScanTransport,
} from '@/shared/api/scans/scanTransport';
import type { ImageEligibility } from './scanCreateSchema';

export const ACTIVE_SCAN_STATUS_LIMIT = 5;

// Eligibility carries a profile, not a platform. These bindings mirror the server's
// PublicImageScansService/ScansService.acceptsPinned and the two exact nginx policies
// (NGINX_ARCHIVE_TARGET and NGINX_LOCAL_POLICY). There is no fallback platform.
const platformByProfile = {
  'public-hub-profile': 'linux/amd64',
  'alpine-only': 'linux/amd64',
  'isolated-exact-profile': 'linux/amd64',
  'qualified-exact-profile': 'linux/amd64',
  unsupported: null,
} as const satisfies Record<ImageEligibility['eligibility'], string | null>;

export function activeScanTarget(
  image: string,
  checks: readonly ScanCheck[],
  eligibility: ImageEligibility | null,
) {
  if (eligibility?.imageReference !== image || !pinnedPublicImage.safeParse(image).success) {
    return null;
  }

  const profile = eligibility.eligibility;
  const platform = Object.hasOwn(platformByProfile, profile) ? platformByProfile[profile] : null;
  const selected = scanChecks.filter((check) => checks.includes(check));

  return platform && selected.length
    ? { image, digest: image.split('@')[1], profile, platform, checks: selected }
    : null;
}

type Target = NonNullable<ReturnType<typeof activeScanTarget>>;
const isActive = (state: ScanStatus['state']) => state === 'queued' || state === 'running';

export async function findActiveScan(
  transport: Pick<ScanTransport, 'get' | 'listPage'>,
  target: Target,
  signal: AbortSignal,
) {
  if (!transport.listPage) {
    throw new Error('Постраничная история недоступна');
  }

  signal.throwIfAborted();
  const { scans } = await transport.listPage(undefined, signal);
  signal.throwIfAborted();
  const candidates = scans
    .filter(
      (scan) =>
        isActive(scan.state) &&
        scan.targetLabel === target.image &&
        scan.digest === target.digest &&
        scan.platform === target.platform,
    )
    .slice(0, ACTIVE_SCAN_STATUS_LIMIT);
  for (const scan of candidates) {
    const status = await transport.get(scan.scanId, signal);
    signal.throwIfAborted();
    // The owner's list binds the immutable repo@digest to this ID. A legacy status
    // may omit the reference; if supplied, it must agree with the list.
    const checks = status.checks;

    if (
      status.scanId === scan.scanId &&
      isActive(status.state) &&
      status.digest === target.digest &&
      status.platform === target.platform &&
      (status.imageReference === undefined || status.imageReference === target.image) &&
      checks?.length === target.checks.length &&
      target.checks.every((check) => checks.includes(check))
    ) {
      return { scanId: scan.scanId, state: status.state };
    }
  }

  return null;
}
