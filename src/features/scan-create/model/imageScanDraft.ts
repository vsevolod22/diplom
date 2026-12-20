import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import type { FormValues } from '../scanCreateSchema';

export type ImageScanDraft = {
  target: string;
  checks: FormValues['checks'];
  manualOpen: boolean;
};

type StoredDraft = ImageScanDraft & {
  subject: string;
  generation: number;
  marker: string;
};

export type ImageScanHandoffState = {
  imageScanHandoff: string;
};

// Tab-memory only: the draft value never goes to history or storage.
// A non-secret one-time marker travels through Link state (Docker -> GitHub -> Docker);
// the draft can only be restored for the same owner/session/marker and valid content.
let activeDraft: StoredDraft | null = null;
let returningMarker: string | null = null;
let markerSequence = 0;

export function createImageScanHandoffMarker(): string {
  markerSequence += 1;

  return `image-handoff-${markerSequence.toString(36)}`;
}

export function readImageScanHandoffMarker(state: unknown): string | null {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return null;
  }

  const value = (state as { imageScanHandoff?: unknown }).imageScanHandoff;

  return typeof value === 'string' && /^image-handoff-[a-z0-9]{1,16}$/.test(value) ? value : null;
}

export function handoffLinkState(marker: string | null): ImageScanHandoffState | undefined {
  return marker ? { imageScanHandoff: marker } : undefined;
}

export function parseImageScanDraft(raw: unknown): ImageScanDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const value = raw as Record<string, unknown>;

  if (
    typeof value.target !== 'string' ||
    typeof value.manualOpen !== 'boolean' ||
    !Array.isArray(value.checks)
  ) {
    return null;
  }

  if (value.target !== '' && !publicImageReference.safeParse(value.target).success) {
    return null;
  }

  if (
    value.checks.some(
      (check) => typeof check !== 'string' || !(scanChecks as readonly string[]).includes(check),
    )
  ) {
    return null;
  }

  const canonical = scanChecks.filter((check) => (value.checks as string[]).includes(check));

  if (canonical.length !== value.checks.length) {
    return null;
  }

  return { target: value.target, checks: canonical, manualOpen: value.manualOpen };
}

export function readImageScanDraft(
  subject: string | null,
  generation: number,
  marker: string | null,
): ImageScanDraft | null {
  if (!subject || !marker || !activeDraft) {
    return null;
  }

  if (
    activeDraft.subject !== subject ||
    activeDraft.generation !== generation ||
    activeDraft.marker !== marker
  ) {
    return null;
  }

  return parseImageScanDraft(activeDraft);
}

export function writeImageScanDraft(
  subject: string | null,
  generation: number,
  marker: string,
  draft: ImageScanDraft,
): void {
  if (!subject || !marker) {
    return;
  }

  const target = draft.target && publicImageReference.safeParse(draft.target).success ? draft.target : '';
  const checks = scanChecks.filter((check) => draft.checks.includes(check));
  activeDraft = { subject, generation, marker, target, checks, manualOpen: draft.manualOpen };
}

export function retainImageScanDraftForTransition(subject: string, generation: number, marker: string): void {
  if (
    !activeDraft ||
    activeDraft.subject !== subject ||
    activeDraft.generation !== generation ||
    activeDraft.marker !== marker
  ) {
    clearImageScanDraft(subject);
  }
}

export function markImageScanDraftReturn(marker: string | null): void {
  returningMarker = marker;
}

export function releaseImageScanDraftFromGitHub(): void {
  if (returningMarker !== null) {
    returningMarker = null;

    return;
  }

  if (activeDraft) {
    clearImageScanDraft(activeDraft.subject);
  }
}

export function discardImageScanDraftForTarget(
  subject: string | null,
  generation: number,
  target?: string,
): void {
  if (!activeDraft || !subject || activeDraft.subject !== subject || activeDraft.generation !== generation) {
    return;
  }

  if (target && activeDraft.target !== target) {
    return;
  }

  clearImageScanDraft(subject);
}

export function clearImageScanDraft(subject: string): void {
  if (activeDraft?.subject !== subject) {
    return;
  }

  activeDraft = null;
}
