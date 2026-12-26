import type { ArchiveReceipt } from '../oci/bounded-image-archive.js';
import type { ImageReference } from './image-reference.js';
import type { ImageSuggestion } from './image-search.js';

export type Receipt = { scanId: string; statusUrl: string; eventsUrl: string };

export function receipt(scanId: string): Receipt {
  const statusUrl = `/api/v1/scans/${scanId}`;

  return { scanId, statusUrl, eventsUrl: `${statusUrl}/events` };
}

export function pinnedImageReference(target: Pick<ArchiveReceipt, 'registry' | 'repository' | 'digest'>) {
  return `${target.registry}/${target.repository}@${target.digest}`;
}

export function eligibilityProfileName(
  reference: ImageReference,
  { qualified, supported }: { qualified: boolean; supported: boolean },
): ImageSuggestion['eligibility'] {
  if (qualified) {
    return 'qualified-exact-profile';
  }

  if (!supported) {
    return 'unsupported';
  }

  return reference.repository === 'library/alpine' ? 'alpine-only' : 'isolated-exact-profile';
}
