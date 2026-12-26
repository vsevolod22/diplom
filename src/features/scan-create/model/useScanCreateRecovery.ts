import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import type { UseFormSetValue } from 'react-hook-form';
import { scanSession } from '@/shared/api/auth/scanSession';
import {
  readPendingCreateIntent,
  type CreateRefusal,
  type PendingCreateIntent,
} from '@/shared/api/scans/pendingCreateIntent';
import type { FormValues } from '../scanCreateSchema';
import { activeAdmissionRefusal, isRegistryRateLimited } from './useCreateAdmission';
import { intentForEntry, selectionForEntry, type ScanCreateEntry } from './useScanCreateEntry';

const pinnedNginx = /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/;

// This optional shortcut is independent of the owner-bound pending intent.
function readSavedTarget(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSavedTarget(key: string, value: string | null) {
  try {
    if (value === null) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
    }
  } catch {
    /* A storage failure must leave the current form usable. */
  }
}

function useSavedTarget(entry: ScanCreateEntry, setValue: UseFormSetValue<FormValues>) {
  const { demo, subject, epoch } = entry.owner;
  const { initialIntent, repeatId, initialDraft } = entry;
  const savedIdentity = useRef('');
  const key = subject ? `scan-target-v1:${subject}` : '';
  useEffect(() => {
    if (!subject || demo) {
      return;
    }

    if (savedIdentity.current && savedIdentity.current !== key) {
      writeSavedTarget(savedIdentity.current, null);
    }

    savedIdentity.current = key;
    const saved = initialIntent || repeatId || initialDraft ? null : readSavedTarget(key);

    if (saved && pinnedNginx.test(saved)) {
      setValue('imageReference', saved);
    } else if (saved) {
      writeSavedTarget(key, null);
    }

    return () => {
      const session = scanSession();

      if (session.subject !== subject || session.generation !== epoch) {
        writeSavedTarget(key, null);
      }
    };
  }, [subject, epoch, demo, key, setValue, initialIntent, repeatId, initialDraft]);

  return {
    key,
    saveTarget(reference: string | null) {
      if (key && !demo) {
        writeSavedTarget(key, reference?.includes('/nginx@') ? reference : null);
      }
    },
  };
}

type RecoveryControls = {
  setValue: UseFormSetValue<FormValues>;
  setManualOpen: (open: boolean) => void;
  attempt: RefObject<PendingCreateIntent | null>;
  submissionVersion: RefObject<number>;
  setCreateRefusal: Dispatch<SetStateAction<CreateRefusal | null>>;
  clearPreview: () => void;
  blockAutomaticRegistryRetry: () => void;
};

export function useScanCreateRecovery(
  entry: ScanCreateEntry,
  {
    setValue,
    setManualOpen,
    attempt,
    submissionVersion,
    setCreateRefusal,
    clearPreview,
    blockAutomaticRegistryRetry,
  }: RecoveryControls,
) {
  const { demo, subject, epoch, sessionIdentity } = entry.owner;
  const { repeatId, repeat, ownerDraft: draft } = entry;
  const selectedFromDiscovery = useRef(false);
  const [draftIdentity, setDraftIdentity] = useState(sessionIdentity);
  const [restoredAttempt, setRestoredAttempt] = useState(!!entry.initialIntent);
  const { key, saveTarget } = useSavedTarget(entry, setValue);

  // Discovery calls this on its owner transition, before preview scheduling.
  // Reading again matters: the entry snapshot is not authority for a new session.
  const onOwnerChange = useCallback(
    (resetDiscoveryInputs: (search?: string) => void) => {
      ++submissionVersion.current;
      setDraftIdentity(sessionIdentity);
      attempt.current = null;
      selectedFromDiscovery.current = false;
      const pending = demo ? null : readPendingCreateIntent({ subject, generation: epoch });

      if (isRegistryRateLimited(pending?.refusal)) {
        blockAutomaticRegistryRetry();
      }

      const restored = intentForEntry(pending, repeatId, draft);
      setRestoredAttempt(!!restored);
      setCreateRefusal(restored?.refusal ?? activeAdmissionRefusal(pending?.refusal));
      clearPreview();
      const saved = key ? readSavedTarget(key) : null;
      const restoredTag =
        !restored && draft && !draft.manualOpen && !draft.target.includes('@')
          ? draft.target.replace(/^registry-1\.docker\.io\//, '')
          : '';
      resetDiscoveryInputs(restoredTag);
      selectedFromDiscovery.current = !!restoredTag;

      const selection = selectionForEntry(restored, repeat, draft);

      if (selection) {
        attempt.current = restored;
        setValue('imageReference', selection.imageReference);
        setValue('checks', selection.checks);

        if (!restored && draft) {
          setManualOpen(draft.manualOpen);
        }
      } else if (repeatId) {
        // An unavailable report must not fall through to a remembered image.
        setValue('imageReference', '');
      } else if (saved && pinnedNginx.test(saved)) {
        setValue('imageReference', saved);
        setValue('checks', ['secret']);
      } else {
        setValue('imageReference', '');
        setValue('checks', ['secret']);
        setManualOpen(false);
      }
    },
    [
      demo,
      subject,
      epoch,
      sessionIdentity,
      key,
      draft,
      repeatId,
      repeat,
      attempt,
      submissionVersion,
      setCreateRefusal,
      setValue,
      setManualOpen,
      clearPreview,
      blockAutomaticRegistryRetry,
    ],
  );

  function clearAttemptSelection() {
    attempt.current = null;
    setRestoredAttempt(false);
    setCreateRefusal(activeAdmissionRefusal);
  }

  return {
    onOwnerChange,
    clearAttemptSelection,
    restoredAttempt,
    selectedFromDiscovery,
    draftIdentity,
    saveTarget,
  };
}
