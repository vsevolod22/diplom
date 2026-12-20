import { useCallback, useSyncExternalStore } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';

type Session = { subject: string; generation: number };
const changes = new EventTarget();

function storageKey(subject: string, scanId: string) {
  return `oci-vision:v1:user:${encodeURIComponent(subject)}:submitted-image:${encodeURIComponent(scanId)}`;
}

function taggedReference(reference: unknown): string | undefined {
  const { data } = publicImageReference.safeParse(reference);

  return data?.includes('@') ? undefined : data;
}

export function rememberSubmittedImageTag(session: Session, scanId: string, reference: string) {
  const current = scanSession();

  if (current.subject !== session.subject || current.generation !== session.generation) {
    return;
  }

  const tagged = taggedReference(reference);

  if (!tagged) {
    return;
  }

  try {
    const key = storageKey(session.subject, scanId);

    // Keep the first accepted tagged request for this report, including on an idempotent retry.
    if (taggedReference(window.sessionStorage.getItem(key))) {
      return;
    }

    window.sessionStorage.setItem(key, tagged);
    changes.dispatchEvent(new Event(key));
  } catch {
    // Storage restrictions must not interfere with an accepted launch.
  }
}

export function readSubmittedImageTag(
  subject: string | null,
  scanId: string | undefined,
  target: string | undefined,
) {
  if (!subject || subject !== scanSession().subject || !scanId || !target) {
    return;
  }

  const pinned = publicImageReference.safeParse(target).data;

  if (!pinned?.includes('@')) {
    return;
  }

  try {
    const tagged = taggedReference(window.sessionStorage.getItem(storageKey(subject, scanId)));

    if (tagged && tagged.slice(0, tagged.lastIndexOf(':')) === pinned.split('@')[0]) {
      return tagged;
    }
  } catch {
    // An older report or a browser without storage still shows the verified target.
  }
}

export function useSubmittedImageTag(scanId: string | undefined, target: string | undefined, demo: boolean) {
  const { subject } = useScanSession();
  const key = !demo && subject && scanId && target ? storageKey(subject, scanId) : undefined;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!key) {
        return () => {};
      }

      changes.addEventListener(key, notify);

      return () => changes.removeEventListener(key, notify);
    },
    [key],
  );

  return useSyncExternalStore(
    subscribe,
    () => (demo ? undefined : readSubmittedImageTag(subject, scanId, target)),
    () => undefined,
  );
}
