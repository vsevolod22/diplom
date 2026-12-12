import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ScanCreateViewProps } from './model/viewTypes';
import { useCreateEligibility, useCreateEligibilityPreview } from './model/useCreateEligibility';
import { useImageDiscovery } from './model/useImageDiscovery';
import { submitScanCreate } from './model/submitScanCreate';
import { deriveScanCreateSelection, formSchema, imageReferenceError, pinnedExample, type FormValues, type ImageSuggestion } from './scanCreateSchema';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { scanSession } from '@/shared/api/auth/scanSession';
import { readPendingCreateIntent, type PendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import { lookupExampleDigest, normalizeDockerHubReference, OLDER_IMAGE_PRESETS } from './model/imageSelection';

const manualExamples = [...OLDER_IMAGE_PRESETS, pinnedExample];
const emptyCheckTemplate: FormValues['checks'] | null = null;

function parseCheckTemplate(raw: unknown): FormValues['checks'] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > scanChecks.length) return emptyCheckTemplate;
  const values = raw.filter((value): value is FormValues['checks'][number] =>
    typeof value === 'string' && (scanChecks as readonly string[]).includes(value));
  if (values.length !== raw.length) return emptyCheckTemplate;
  const canonical = scanChecks.filter(check => values.includes(check));
  return canonical.length === values.length ? canonical : emptyCheckTemplate;
}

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
  const [savedCheckTemplate, setSavedCheckTemplate] = useWorkspacePreference(
    'check-template', demo, emptyCheckTemplate, parseCheckTemplate,
  );

  // The coordinator owns consent and the submission state shared by form edits, owner resets and submit.
  const [confirmed, setConfirmed] = useState(false);
  const [submissionPhase, setSubmissionPhase] = useState<ScanCreateViewProps['submissionPhase']>(null);
  const busy = submissionPhase !== null;
  const submitting = useRef(false);
  const selectedTarget = useRef<ImageSuggestion | null>(null);
  const savedIdentity = useRef('');
  const attempt = useRef<PendingCreateIntent | null>(initialIntent);
  const [restoredAttempt, setRestoredAttempt] = useState(!!initialIntent);
  // Changing back to the same values must not revive a preflight for an earlier consent.
  const submissionVersion = useRef(0);
  const [admissionWait, setAdmissionWait] = useState<ScanWait | null>(null);
  const resetSubmissionState = useCallback(() => {
    setAdmissionWait(null); setSubmissionPhase(null);
  }, []);
  const {
    preview, requestFresh, localEligibility, eligibilityBusy, eligibilityPending, eligibilityAccessError,
    eligibilityError, eligibilityWait, clearPreview, invalidatePreview, consumeReadyPreview, recordAccessDenial,
  } = useCreateEligibility(subject, epoch, demo, resetSubmissionState);
  // Both limits block launch, so the countdown must reach the later deadline.
  const wait = admissionWait && (!eligibilityWait || admissionWait.until >= eligibilityWait.until)
    ? admissionWait : eligibilityWait;
  const waitLabel = wait ? {
    admission: 'Скан не создан.',
    capacity: 'Сервис перегружен.',
    concurrency: 'Проверка доступности уже идёт.',
    rate: 'Слишком много запросов.',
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
  const recovering = restoredAttempt && attempt.current?.target === imageReference && attempt.current.checks === checkIdentity;
  useCreateEligibilityPreview(preview, eligibilityReference, checkIdentity, recovering);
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
      attempt.current = pending;
      setValue('imageReference', pending.target);
      setValue('checks', scanChecks.filter(check => pending.checks.split(',').includes(check)));
    } else if (saved && /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(saved)) {
      selectedTarget.current = { label: 'Сохранённая закреплённая цель', reference: saved, scannable: false };
      setValue('imageReference', saved);
    } else setValue('imageReference', '');
  }, [demo, subject, epoch, setValue, clearPreview]);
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
    if (getValues('imageReference') !== target.reference) {
      invalidatePreview();
      attempt.current = null;
    }
    setValue('imageReference', target.reference, { shouldValidate: true });
    setConfirmed(false);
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
        message: imageReferenceError,
      }, { shouldFocus: true });
      return;
    }
    if (normalized !== raw) selectTarget({ label: 'Введённый адрес', reference: normalized, scannable: false });
  }

  const { localSelected, localCheckSets } = deriveScanCreateSelection({
    localEligibility, imageReference,
  });

  function create(values: FormValues) {
    return submitScanCreate(values, {
      demo, live, navigate,
      form: { confirmed, getValues, clearConfirmation: () => setConfirmed(false) },
      eligibility: {
        requestFresh, consumeReadyPreview, eligibilityBusy, eligibilityAccessError, recordAccessDenial, eligibilityWaiting,
      },
      submission: {
        busy, admissionWaiting,
        refs: { submitting, attempt, submissionVersion },
        setSubmissionPhase, setAdmissionWait,
      },
    });
  }

  function changeChecks() {
    ++submissionVersion.current;
    invalidatePreview();
    setConfirmed(false);
    attempt.current = null;
  }

  return {
    demo,
    live: !!live,
    busy,
    submissionPhase,
    ...discovery,
    imageReference,
    errors,
    manualReference: register('imageReference', {
      onChange: () => {
        ++submissionVersion.current;
        invalidatePreview();
        selectedTarget.current = null;
        setConfirmed(false);
        attempt.current = null;
        if (errors.imageReference?.type === 'manual') clearErrors('imageReference');
      },
      onBlur: () => normalizeManualReference(false),
    }),
    checkRegistrations: localSelected ? null : {
      secret: register('checks', { onChange: changeChecks }),
      sbom: register('checks', { onChange: changeChecks }),
      vuln: register('checks', { onChange: changeChecks }),
      config: register('checks', { onChange: changeChecks }),
    },
    localSelected,
    localCheckSets,
    savedCheckTemplate,
    onSaveCheckTemplate: () => {
      if (busy || !canonicalSelected.length) return;
      setSavedCheckTemplate([...canonicalSelected]);
    },
    onClearCheckTemplate: () => setSavedCheckTemplate(emptyCheckTemplate),
    canonicalSelected,
    checks,
    eligibilityAccessError,
    eligibilityBusy,
    eligibilityPending,
    admissionWaiting,
    eligibilityWaiting,
    localEligibility,
    eligibilityError,
    confirmed,
    wait,
    waitLabel,
    waitSeconds,
    onSubmit: event => {
      event.preventDefault();
      if (!submitting.current) void handleSubmit(() => {})(event);
    },
    onLaunch: () => {
      if (submitting.current) return;
      const version = submissionVersion.current;
      void handleSubmit(values => {
        if (submissionVersion.current === version) return create(values);
      })();
    },
    selectTarget,
    normalizeManualReference,
    onManualKeyDown: event => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      normalizeManualReference(true);
    },
    onCheckSetChange: set => {
      const canonical = scanChecks.filter(check => set.includes(check));
      const identity = canonical.join(',');
      if (!identity || identity === canonicalSelected.join(',') ||
        localSelected && !localCheckSets.some(allowed => allowed.join(',') === identity)) return;
      changeChecks();
      setValue('checks', canonical, { shouldValidate: true });
    },
    onConsentChange: event => { ++submissionVersion.current; setConfirmed(event.target.checked); },
  };
}
