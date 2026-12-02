import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ScanCreateViewProps } from './model/viewTypes';
import { useCreateEligibility, useCreateEligibilityPreview } from './model/useCreateEligibility';
import { useImageDiscovery } from './model/useImageDiscovery';
import { submitScanCreate } from './model/submitScanCreate';
import { deriveScanCreateSelection, formSchema, pinnedExample, type FormValues, type ImageSuggestion } from './scanCreateSchema';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { scanSession } from '@/shared/api/auth/scanSession';
import { readPendingCreateIntent, type PendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { lookupExampleDigest, normalizeDockerHubReference, OLDER_IMAGE_PRESETS } from './model/imageSelection';

const manualExamples = [...OLDER_IMAGE_PRESETS, pinnedExample];

// Remembering a convenient target is optional; storage denial must not disable scan creation.
function readSavedTarget(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function writeSavedTarget(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* The current form and owner-bound pending intent remain usable without storage. */ }
}


// Called by the existing page inside LiveScanSession’s keyed provider; no new reset boundary.
export function useScanCreate(demo: boolean): ScanCreateViewProps {
  const live = useLiveScanSession();
  const subject = live?.scope[2] ?? null;
  const epoch = live?.scope[1] ?? -1;
  const sessionIdentity = live?.scope.join(':') ?? '';
  const [initialIntent] = useState(() => demo ? null : readPendingCreateIntent({ subject, generation: epoch }));
  const {
    register,
    control,
    setValue,
    getValues,
    handleSubmit,
    setError: setFieldError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      imageReference: initialIntent?.target ?? '',
      checks: initialIntent ? scanChecks.filter(check => initialIntent.checks.split(',').includes(check)) : ['secret'],
    },
  });
  const imageReference = useWatch({ control, name: 'imageReference' });
  const checks = useWatch({ control, name: 'checks' }) ?? [];

  // The coordinator owns consent and the submission state shared by form edits, owner resets and submit.
  const [confirmed, setConfirmed] = useState(false);
  const [submissionPhase, setSubmissionPhase] = useState<ScanCreateViewProps['submissionPhase']>(null);
  const busy = submissionPhase !== null;
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const selectedTarget = useRef<ImageSuggestion | null>(null);
  const savedIdentity = useRef('');
  const attempt = useRef<PendingCreateIntent | null>(initialIntent);
  const [restoredAttempt, setRestoredAttempt] = useState(!!initialIntent);
  // Changing back to the same values must not revive a preflight for an earlier consent.
  const submissionVersion = useRef(0);
  const [admissionWait, setAdmissionWait] = useState<ScanWait | null>(null);
  const resetSubmissionState = useCallback(() => {
    setAdmissionWait(null); setError(''); setSubmissionPhase(null);
  }, []);
  const {
    preview, requestFresh, localEligibility, eligibilityBusy, eligibilityPending, eligibilityAccessError,
    eligibilityError, eligibilityWait, recoveryApproval, clearPreview, clearPreviewBusy, recordAccessDenial, retryEligibility,
  } = useCreateEligibility(subject, epoch, demo, resetSubmissionState);
  const wait = admissionWait ?? eligibilityWait;
  const waitLabel = wait ? {
    admission: 'Ожидание допуска запуска', capacity: 'Сервер проверки допуска заполнен',
    concurrency: 'Проверка допуска уже выполняется', rate: 'Лимит частоты проверки допуска',
  }[wait.reason] : '';
  const [waitSeconds, setWaitSeconds] = useState(0);
  useEffect(() => {
    if (!wait) { setWaitSeconds(0); return; }
    const tick = () => setWaitSeconds(Math.max(0, Math.ceil((wait.until - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [wait]);
  const eligibilityWaiting = !!eligibilityWait && eligibilityWait.until > Date.now();
  const admissionWaiting = !!admissionWait && admissionWait.until > Date.now();
  const navigate = useNavigate();
  useEffect(() => () => { ++submissionVersion.current; }, []);
  useEffect(() => {
    if (!subject || demo) return;
    const key = `scan-target-v1:${subject}`;
    if (savedIdentity.current && savedIdentity.current !== key) writeSavedTarget(savedIdentity.current, null);
    savedIdentity.current = key;
    const saved = readSavedTarget(key);
    if (saved && /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(saved)) {
      selectedTarget.current = { label: 'Сохранённая закреплённая цель', reference: saved, scannable: false };
      setValue('imageReference', saved);
    } else if (saved) writeSavedTarget(key, null);
    const currentEpoch = epoch;
    return () => {
      const session = scanSession();
      if (session.subject !== subject || session.generation !== currentEpoch) writeSavedTarget(key, null);
    };
  }, [subject, epoch, demo, setValue]);
  const eligibilityReference = publicImageReference.safeParse(imageReference).success ? imageReference : null;
  const canonicalSelected = scanChecks.filter(check => checks.includes(check));
  const checkIdentity = canonicalSelected.join(',');
  useCreateEligibilityPreview(preview, eligibilityReference, checkIdentity, restoredAttempt);
  const onOwnerChange = useCallback((resetDiscoveryInputs: () => void) => {
    ++submissionVersion.current;
    // Reset the picker after invalidating the old submit and before restoring the form.
    resetDiscoveryInputs();
    setConfirmed(false); attempt.current = null; selectedTarget.current = null;
    const pending = !demo ? readPendingCreateIntent({ subject, generation: epoch }) : null;
    setRestoredAttempt(!!pending);
    clearPreview();
    // Restore only the same revalidated owner's intent, never consent or eligibility.
    const saved = subject ? readSavedTarget(`scan-target-v1:${subject}`) : null;
    if (pending) {
      clearPreviewBusy();
      attempt.current = pending;
      setValue('imageReference', pending.target);
      setValue('checks', scanChecks.filter(check => pending.checks.split(',').includes(check)));
    } else if (saved && /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(saved)) {
      selectedTarget.current = { label: 'Сохранённая закреплённая цель', reference: saved, scannable: false };
      setValue('imageReference', saved);
    } else setValue('imageReference', '');
  }, [demo, subject, epoch, setValue, clearPreview, clearPreviewBusy]);
  const discovery = useImageDiscovery({
    demo, subject, epoch, sessionIdentity, busy, onOwnerChange,
    isSubmitting: () => submitting.current,
    onNavigateStep: () => { ++submissionVersion.current; setConfirmed(false); },
  });
  function selectTarget(target: ImageSuggestion) {
    if (busy || submitting.current || !publicImageReference.safeParse(target.reference).success) return;
    ++submissionVersion.current;
    selectedTarget.current = target;
    if (target.reference.includes('/nginx@') && live) writeSavedTarget(`scan-target-v1:${live.scope[2]}`, target.reference);
    setValue('imageReference', target.reference, { shouldValidate: true });
    setConfirmed(false);
    if (imageReference !== target.reference) attempt.current = null;
    setError('');
  }
  function normalizeManualReference(explicit: boolean) {
    if (busy || submitting.current) return;
    const raw = getValues('imageReference');
    const digest = lookupExampleDigest(raw, manualExamples);
    if (digest) {
      if (!explicit) return;
      if ('target' in digest) selectTarget({ ...digest.target, scannable: false });
      else setFieldError('imageReference', { type: 'manual', message: digest.message }, { shouldFocus: true });
      return;
    }
    const normalized = normalizeDockerHubReference(raw);
    if (!normalized) {
      if (explicit) setFieldError('imageReference', {
        type: 'manual',
        message: 'Укажите публичный образ Docker Hub с тегом, например nginx:1.24 или owner/name:Tag. URL, другие реестры и учётные данные не принимаются.',
      }, { shouldFocus: true });
      return;
    }
    if (normalized !== raw) selectTarget({ label: 'Введённый адрес', reference: normalized, scannable: false });
  }

  const { localSelected, localCheckSets, selectionEligible, recoveryEligible } = deriveScanCreateSelection({
    localEligibility, imageReference, eligibilityBusy, checkIdentity, restoredAttempt, recoveryApproval, epoch,
  });
  const samePendingAttempt = attempt.current?.target === imageReference && attempt.current?.checks === checkIdentity;

  function create(values: FormValues) {
    return submitScanCreate(values, {
      demo, live, navigate,
      form: { confirmed, getValues, clearConfirmation: () => setConfirmed(false) },
      eligibility: {
        requestFresh, localEligibility, eligibilityAccessError, clearPreview, recordAccessDenial,
        selectionEligible, recoveryEligible, eligibilityWaiting,
      },
      submission: {
        busy, restoredAttempt, admissionWaiting,
        refs: { submitting, attempt, submissionVersion },
        setRestoredAttempt, setSubmissionPhase, setAdmissionWait, setError,
      },
    });
  }
  return {
    demo,
    live: !!live,
    busy,
    submissionPhase,
    restoredAttempt,
    ...discovery,
    imageReference,
    errors,
    manualReference: register('imageReference', {
      onChange: () => {
        ++submissionVersion.current; selectedTarget.current = null; setConfirmed(false); attempt.current = null; setError('');
        if (errors.imageReference?.type === 'manual') clearErrors('imageReference');
      },
      onBlur: () => normalizeManualReference(false),
    }),
    checkRegistrations: localSelected ? null : {
      secret: register('checks', { onChange: () => { ++submissionVersion.current; setConfirmed(false); attempt.current = null; setError(''); } }),
      sbom: register('checks', { onChange: () => { ++submissionVersion.current; setConfirmed(false); attempt.current = null; setError(''); } }),
      vuln: register('checks', { onChange: () => { ++submissionVersion.current; setConfirmed(false); attempt.current = null; setError(''); } }),
      config: register('checks', { onChange: () => { ++submissionVersion.current; setConfirmed(false); attempt.current = null; setError(''); } }),
    },
    localSelected,
    localCheckSets,
    canonicalSelected,
    checks,
    eligibilityAccessError,
    eligibilityBusy,
    eligibilityPending,
    admissionWaiting,
    eligibilityWaiting,
    recoveryEligible,
    selectionEligible,
    localEligibility,
    eligibilityError,
    confirmed,
    wait,
    waitLabel,
    waitSeconds,
    samePendingAttempt,
    error,
    onSubmit: event => {
      if (submitting.current) { event.preventDefault(); return; }
      void handleSubmit(create)(event);
    },
    selectTarget,
    normalizeManualReference,
    onManualKeyDown: event => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      normalizeManualReference(true);
    },
    onCheckSetChange: set => { ++submissionVersion.current; setValue('checks', [...set]); setConfirmed(false); attempt.current = null; setError(''); },
    onConsentChange: event => { ++submissionVersion.current; setConfirmed(event.target.checked); },
    onRefreshEligibility: () => {
      if (submitting.current || eligibilityWaiting || admissionWaiting || !retryEligibility()) return;
      setConfirmed(false);
      setError('');
      setAdmissionWait(null);
    },
  };
}
