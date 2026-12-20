import { isTerminalScanState } from '@/features/scan-status/state';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

export const isSavedScan = (status: ScanStatus) => isTerminalScanState(status.state);

export function pinnedTarget(status: ScanStatus) {
  const { digest, platform, imageReference } = status;

  if (
    !digest ||
    !/^sha256:[a-f0-9]{64}$/.test(digest) ||
    !platform ||
    !imageReference?.endsWith(`@${digest}`)
  ) {
    return null;
  }

  return { digest, platform, image: imageReference, repository: imageReference.slice(0, -digest.length - 1) };
}
