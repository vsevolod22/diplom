import { useEffect, useRef } from 'react';
import type { UseFormGetValues } from 'react-hook-form';
import { scanSession } from '@/shared/api/auth/scanSession';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import type { FormValues } from '../scanCreateSchema';
import {
  clearImageScanDraft,
  retainImageScanDraftForTransition,
  writeImageScanDraft,
} from './imageScanDraft';
import { normalizeDockerHubReference } from './imageSelection';
import { canonicalChecks, checksFromIdentity, type ScanFormSelection } from './scanFormSelection';
import type { ScanCreateEntry } from './useScanCreateEntry';

type DraftForm = {
  draftIdentity: string;
  selection: ScanFormSelection;
  manualOpen: boolean;
  getValues: UseFormGetValues<FormValues>;
  isLocked: () => boolean;
};

// Keep the in-tab handoff separate from the Back snapshot for a specific router entry.
export function useImageScanHandoff(
  entry: ScanCreateEntry,
  { draftIdentity, selection, manualOpen, getValues, isLocked }: DraftForm,
) {
  const { demo, subject, epoch, sessionIdentity } = entry.owner;
  const { ownerDraft, handoffMarker } = entry;
  const { imageReference, checkIdentity } = selection;
  const handoffToGitHub = useRef(false);
  useEffect(() => {
    if (!demo && subject && !ownerDraft) {
      clearImageScanDraft(subject);
    }
  }, [demo, subject, epoch, sessionIdentity, ownerDraft]);
  useEffect(() => {
    if (demo || !subject || draftIdentity !== sessionIdentity) {
      return;
    }

    writeImageScanDraft(subject, epoch, handoffMarker, {
      target: imageReference,
      checks: checksFromIdentity(checkIdentity),
      manualOpen,
    });
  }, [
    demo,
    subject,
    epoch,
    sessionIdentity,
    draftIdentity,
    handoffMarker,
    imageReference,
    checkIdentity,
    manualOpen,
  ]);
  useEffect(() => {
    if (demo || !subject) {
      return;
    }

    return () => {
      const session = scanSession();

      if (session.subject !== subject || session.generation !== epoch || !handoffToGitHub.current) {
        clearImageScanDraft(subject);
      } else {
        retainImageScanDraftForTransition(subject, epoch, handoffMarker);
      }
    };
  }, [demo, subject, epoch, handoffMarker]);

  function rememberFormReturn() {
    if (isLocked() || (!demo && !subject)) {
      return;
    }

    // Read RHF at click time: blur can have normalized the address since the last render.
    const raw = getValues('imageReference');
    const normalized = publicImageReference.safeParse(raw).success ? raw : normalizeDockerHubReference(raw);
    const target = normalized && publicImageReference.safeParse(normalized).success ? normalized : '';
    const draft = { target, checks: canonicalChecks(getValues('checks')), manualOpen };
    entry.rememberReturn(draft);

    return draft;
  }

  function prepareImageHandoff() {
    const draft = rememberFormReturn();

    if (!draft || demo || !subject) {
      return;
    }

    handoffToGitHub.current = true;
    writeImageScanDraft(subject, epoch, handoffMarker, draft);
  }

  return { imageHandoffMarker: handoffMarker, rememberFormReturn, prepareImageHandoff };
}
