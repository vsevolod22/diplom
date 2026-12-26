import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import type { CreateRefusal, PendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';
import { bindImageReference, bindScanChecks, useScanCheckTemplate } from './model/scanCreateFields';
import { scanFormSelection } from './model/scanFormSelection';
import { submitScanCreate } from './model/submitScanCreate';
import { useCreateAdmission } from './model/useCreateAdmission';
import { useCreateEligibility, useCreateEligibilityPreview } from './model/useCreateEligibility';
import { useImageDiscovery } from './model/useImageDiscovery';
import { useImageScanHandoff } from './model/useImageScanHandoff';
import { useCreateReceipt, useScanCreateEntry } from './model/useScanCreateEntry';
import { useScanCreateRecovery } from './model/useScanCreateRecovery';
import type { ScanCreateViewProps } from './model/viewTypes';
import { formSchema, type FormValues } from './scanCreateSchema';

// Called by the existing page inside LiveScanSession’s keyed provider; no new reset boundary.
export function useScanCreate(demo: boolean): ScanCreateViewProps & {
  imageHandoffMarker: string;
  prepareImageHandoff: () => void;
} {
  const live = useLiveScanSession();
  const entry = useScanCreateEntry(demo, live);
  const { owner, initialDraft, initialIntent } = entry;
  const [manualOpen, setManualOpen] = useState(initialDraft?.manualOpen ?? false);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    // Short Docker aliases are normalized on blur/Enter, not while typing.
    reValidateMode: 'onSubmit',
    defaultValues: entry.defaultValues,
  });
  const {
    control,
    getValues,
    setValue,
    handleSubmit,
    formState: { errors },
  } = form;
  const imageReference = useWatch({ control, name: 'imageReference' });
  const checks = useWatch({ control, name: 'checks' }) ?? [];
  const selection = scanFormSelection(imageReference, checks);
  const { canonicalSelected, checkIdentity, eligibilityReference } = selection;

  // The form owns the lock, version and attempt across edits, rechecks and late receipts.
  const [submissionPhase, setSubmissionPhase] = useState<ScanCreateViewProps['submissionPhase']>(null);
  const busy = submissionPhase !== null;
  const template = useScanCheckTemplate(demo, busy, canonicalSelected);
  const submitting = useRef(false);
  const attempt = useRef<PendingCreateIntent | null>(initialIntent);
  const submissionVersion = useRef(0);
  const [createRefusal, setCreateRefusal] = useState<CreateRefusal | null>(initialIntent?.refusal ?? null);
  const resetSubmissionState = useCallback(() => {
    setCreateRefusal(null);
    setSubmissionPhase(null);
  }, []);
  const eligibility = useCreateEligibility(owner.subject, owner.epoch, demo, resetSubmissionState);
  const admission = useCreateAdmission(eligibility, selection, createRefusal, initialIntent?.refusal);
  const navigate = useNavigate();
  useEffect(
    () => () => {
      ++submissionVersion.current;
    },
    [],
  );

  const recovery = useScanCreateRecovery(entry, {
    setValue,
    setManualOpen,
    attempt,
    submissionVersion,
    setCreateRefusal,
    clearPreview: eligibility.clearPreview,
    blockAutomaticRegistryRetry: eligibility.blockAutomaticRegistryRetry,
  });
  const { restoredAttempt, selectedFromDiscovery, saveTarget, clearAttemptSelection } = recovery;
  const recovering =
    restoredAttempt && attempt.current?.target === imageReference && attempt.current.checks === checkIdentity;
  const receipt = useCreateReceipt(entry, selection, recovering);
  const isLocked = () => busy || submitting.current;

  function invalidateSelection(selectedTarget?: string) {
    // Editing back to the same values cannot revive an earlier authorization.
    ++submissionVersion.current;

    if (selectedTarget !== undefined) {
      saveTarget(selectedTarget);
    }

    eligibility.invalidateSelection();
  }

  const { onChangeQuery, ...imageFields } = bindImageReference(form, {
    isLocked,
    selectedFromDiscovery,
    saveTarget,
    invalidateSelection,
    clearAttemptSelection,
  });
  const checkFields = bindScanChecks(form, selection, admission.localEligibility, () => {
    invalidateSelection();
    clearAttemptSelection();
  });

  const discovery = useImageDiscovery({
    ...owner,
    busy,
    onOwnerChange: recovery.onOwnerChange,
    isSubmitting: () => submitting.current,
    onChangeQuery,
  });
  // The discovery owner reset clears stale previews. Start the new one only afterwards.
  useCreateEligibilityPreview(
    eligibility.preview,
    eligibilityReference,
    checkIdentity,
    recovering,
    submitting,
    admission.preflightStatus === 'failed' || eligibility.eligibilityWait !== null,
  );
  const handoff = useImageScanHandoff(entry, {
    draftIdentity: recovery.draftIdentity,
    selection,
    manualOpen,
    getValues,
    isLocked,
  });

  function submit(values: FormValues, action: 'launch' | 'recheck') {
    return submitScanCreate(values, action, {
      demo,
      live,
      navigate,
      form: {
        repeatFromReport: entry.repeat,
        getValues,
        newAfterReceipt: receipt.previousReport,
        clearDraft: entry.clearDraft,
      },
      eligibility: {
        requestFresh: eligibility.requestFresh,
        consumeReadyPreview: eligibility.consumeReadyPreview,
        publishPreview: eligibility.publishPreview,
        recordPreflightFailure: eligibility.recordPreflightFailure,
        eligibilityBusy: eligibility.eligibilityBusy,
        eligibilityAccessError: eligibility.eligibilityAccessError,
        recordAccessDenial: eligibility.recordAccessDenial,
        eligibilityWaiting: admission.eligibilityWaiting,
        blockAutomaticRegistryRetry: eligibility.blockAutomaticRegistryRetry,
      },
      submission: {
        busy,
        admissionWaiting: admission.admissionWaiting,
        refs: { submitting, attempt, submissionVersion },
        setSubmissionPhase,
        setCreateRefusal,
      },
    });
  }

  return {
    demo,
    live: !!live,
    busy,
    submissionPhase,
    imageReference,
    manualOpen,
    onManualOpenChange: setManualOpen,
    checks,
    canonicalSelected,
    errors,
    restoredAttempt,
    ...receipt,
    ...discovery,
    ...handoff,
    ...imageFields,
    ...checkFields,
    ...template,
    ...admission,
    onSubmit: (event) => {
      event.preventDefault();

      if (!submitting.current) {
        void handleSubmit(() => {})(event);
      }
    },
    onPrimaryAction: () => {
      if (submitting.current) {
        return;
      }

      const version = submissionVersion.current;
      const action = admission.preflightStatus === 'failed' ? 'recheck' : 'launch';
      void handleSubmit((values) => {
        if (submissionVersion.current === version) {
          return submit(values, action);
        }
      })();
    },
  };
}
