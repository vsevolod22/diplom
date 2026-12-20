import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { readRepeatSelection, repeatImageId } from './model/repeatImageScan';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ScanCreateViewProps } from './model/viewTypes';
import { useCreateEligibility, useCreateEligibilityPreview } from './model/useCreateEligibility';
import { useImageDiscovery } from './model/useImageDiscovery';
import { submitScanCreate } from './model/submitScanCreate';
import {
  deriveScanCreateSelection,
  failureDetailMessage,
  formSchema,
  imageReferenceError,
  pinnedExample,
  type FormValues,
  type ImageSuggestion,
} from './scanCreateSchema';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { scanSession } from '@/shared/api/auth/scanSession';
import {
  isUnconfirmedCreate,
  readPendingCreateIntent,
  subscribeLateCreateReceipt,
  type CreateRefusal,
  type PendingCreateIntent,
} from '@/shared/api/scans/pendingCreateIntent';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import {
  lookupExampleDigest,
  normalizeDockerHubReference,
  OLDER_IMAGE_PRESETS,
} from './model/imageSelection';
import {
  clearImageScanDraft,
  createImageScanHandoffMarker,
  discardImageScanDraftForTarget,
  parseImageScanDraft,
  readImageScanDraft,
  readImageScanHandoffMarker,
  retainImageScanDraftForTransition,
  writeImageScanDraft,
} from './model/imageScanDraft';

const manualExamples = [...OLDER_IMAGE_PRESETS, pinnedExample];
const emptyCheckTemplate: FormValues['checks'] | null = null;

function parseCheckTemplate(raw: unknown): FormValues['checks'] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > scanChecks.length) {
    return emptyCheckTemplate;
  }

  const values = raw.filter(
    (value): value is FormValues['checks'][number] =>
      typeof value === 'string' && (scanChecks as readonly string[]).includes(value),
  );

  if (values.length !== raw.length) {
    return emptyCheckTemplate;
  }

  const canonical = scanChecks.filter((check) => values.includes(check));

  return canonical.length === values.length ? canonical : emptyCheckTemplate;
}

// Remembering a convenient target is optional; storage denial must not disable scan creation.
function readSavedTarget(key: string): string | null {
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
    /* The current form and owner-bound pending intent remain usable without storage. */
  }
}

// Called by the existing page inside LiveScanSession’s keyed provider; no new reset boundary.
export function useScanCreate(demo: boolean): ScanCreateViewProps & {
  imageHandoffMarker: string;
  prepareImageHandoff: () => void;
} {
  const live = useLiveScanSession();
  const subject = live?.scope[2] ?? null;
  const epoch = live?.scope[1] ?? -1;
  const sessionIdentity = live?.scope.join(':') ?? '';
  const client = useQueryClient();
  const { state, search, key } = useLocation();
  const navigationType = useNavigationType();
  // Keep the entry selection stable when the already-active source is clicked.
  const [repeatId] = useState(() =>
    demo
      ? null
      : (repeatImageId(search) ??
        (typeof state?.repeatImageScan === 'string' ? (state.repeatImageScan as string) : null)),
  );
  const returnKey = [...(live?.scope ?? ['demo', scanSession().generation]), 'image-form-return', key];
  const [initialDraft] = useState(() => {
    const back = navigationType === 'POP' ? parseImageScanDraft(client.getQueryData(returnKey)) : null;

    return (
      back ??
      (demo || repeatId ? null : readImageScanDraft(subject, epoch, readImageScanHandoffMarker(state)))
    );
  });
  // Consume the handoff once. Later visits to this entry must not revive an
  // older selection after the user edits or clears the form.
  const [incomingReturnKey] = useState(() => (navigationType === 'POP' && initialDraft ? returnKey : null));
  useEffect(() => {
    if (incomingReturnKey) {
      client.removeQueries({ queryKey: incomingReturnKey, exact: true });
    }
  }, [client, incomingReturnKey]);
  const [initialIntent] = useState(() => {
    const pending = demo ? null : readPendingCreateIntent({ subject, generation: epoch });

    return (repeatId || initialDraft) && pending && !isUnconfirmedCreate(pending) ? null : pending;
  });
  const [initialRepeat] = useState(() =>
    repeatId && live && !initialIntent && !initialDraft
      ? { sessionIdentity, selection: readRepeatSelection(client, live.scope, repeatId) }
      : null,
  );
  const repeat = initialRepeat?.sessionIdentity === sessionIdentity ? initialRepeat.selection : null;
  const [handoffMarker] = useState(() => createImageScanHandoffMarker());
  const [initialIdentity] = useState(sessionIdentity);
  const [manualOpen, setManualOpen] = useState(initialDraft?.manualOpen ?? false);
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
    // Short Docker aliases are normalized on blur/Enter, not while typing.
    reValidateMode: 'onSubmit',
    defaultValues: {
      imageReference: initialIntent?.target ?? repeat?.imageReference ?? initialDraft?.target ?? '',
      checks: initialIntent
        ? scanChecks.filter((check) => initialIntent.checks.split(',').includes(check))
        : (repeat?.checks ?? initialDraft?.checks ?? ['secret']),
    },
  });
  const imageReference = useWatch({ control, name: 'imageReference' });
  const checks = useWatch({ control, name: 'checks' }) ?? [];
  const [savedCheckTemplate, setSavedCheckTemplate, savedCheckTemplatePersistence] = useWorkspacePreference(
    'check-template',
    demo,
    emptyCheckTemplate,
    parseCheckTemplate,
  );

  // The coordinator owns the submission state shared by form edits, owner resets and submit.
  const [submissionPhase, setSubmissionPhase] = useState<ScanCreateViewProps['submissionPhase']>(null);
  const busy = submissionPhase !== null;
  const submitting = useRef(false);
  const selectedFromDiscovery = useRef(false);
  const handoffToGitHub = useRef(false);
  const savedIdentity = useRef('');
  const [draftIdentity, setDraftIdentity] = useState(sessionIdentity);
  const attempt = useRef<PendingCreateIntent | null>(initialIntent);
  const [restoredAttempt, setRestoredAttempt] = useState(!!initialIntent);
  // Changing back to the same values must not revive a preflight for an earlier consent.
  const submissionVersion = useRef(0);
  const [createRefusal, setCreateRefusal] = useState<CreateRefusal | null>(initialIntent?.refusal ?? null);
  const resetSubmissionState = useCallback(() => {
    setCreateRefusal(null);
    setSubmissionPhase(null);
  }, []);
  const {
    preview,
    requestFresh,
    localEligibility,
    eligibilityBusy,
    eligibilityPending,
    eligibilityAccessError,
    eligibilityError,
    eligibilityWait,
    clearPreview,
    invalidateSelection,
    consumeReadyPreview,
    recordAccessDenial,
    publishPreview,
    recordPreflightFailure,
    blockAutomaticRegistryRetry,
    preflightStatus: checkedStatus,
  } = useCreateEligibility(subject, epoch, demo, resetSubmissionState);
  // Both limits block launch, so the countdown must reach the later deadline.
  const admissionWait: ScanWait | null =
    createRefusal && 'retryAt' in createRefusal
      ? { reason: 'admission', until: createRefusal.retryAt, localPause: createRefusal.localPause }
      : null;
  const wait =
    admissionWait && (!eligibilityWait || admissionWait.until >= eligibilityWait.until)
      ? admissionWait
      : eligibilityWait;
  const refusalLabel = createRefusal?.priorUnknown
    ? 'Повтор отклонён. Результат первой попытки неизвестен. Проверьте историю.'
    : 'Скан не создан.';
  const waitLabel = wait
    ? {
        admission: `${refusalLabel} ${createRefusal?.reason === 'capacity' ? 'Достигнут лимит запуска сканов.' : 'Сервис ограничил запросы на запуск.'}`,
        capacity: 'Сервис временно ограничил проверки доступности.',
        concurrency: 'Сервис занят: новый запрос проверки доступности не принят.',
        rate: 'Слишком много запросов на проверку доступности.',
      }[wait.reason]
    : '';
  const waitUntil = wait?.until;
  const [, refreshWait] = useState(0);
  useEffect(() => {
    if (waitUntil === undefined) {
      return;
    }

    let timer: number | undefined;
    function scheduleTick(until: number) {
      const remaining = until - Date.now();

      if (remaining <= 0) {
        return;
      }

      timer = window.setTimeout(
        () => {
          refreshWait((value) => value + 1);
          scheduleTick(until);
        },
        remaining % 1000 || 1000,
      );
    }

    scheduleTick(waitUntil);

    return () => window.clearTimeout(timer);
  }, [waitUntil]);
  const now = Date.now();
  const waitSeconds = waitUntil === undefined ? 0 : Math.max(0, Math.ceil((waitUntil - now) / 1000));
  const eligibilityWaiting = !!eligibilityWait && eligibilityWait.until > now;
  const admissionWaiting = !!admissionWait && admissionWait.until > now;
  const navigate = useNavigate();
  useEffect(
    () => () => {
      ++submissionVersion.current;
    },
    [],
  );
  useEffect(() => {
    if (!subject || demo) {
      return;
    }

    const key = `scan-target-v1:${subject}`;

    if (savedIdentity.current && savedIdentity.current !== key) {
      writeSavedTarget(savedIdentity.current, null);
    }

    savedIdentity.current = key;
    const saved = initialIntent || repeatId || initialDraft ? null : readSavedTarget(key);

    if (saved && /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(saved)) {
      setValue('imageReference', saved);
    } else if (saved) {
      writeSavedTarget(key, null);
    }

    const currentEpoch = epoch;

    return () => {
      const session = scanSession();

      if (session.subject !== subject || session.generation !== currentEpoch) {
        writeSavedTarget(key, null);
      }
    };
  }, [subject, epoch, demo, setValue, initialIntent, repeatId, initialDraft]);
  const eligibilityReference = publicImageReference.safeParse(imageReference).success ? imageReference : null;
  const canonicalSelected = scanChecks.filter((check) => checks.includes(check));
  const checkIdentity = canonicalSelected.join(',');
  const registryRefusal =
    createRefusal?.reason === 'unavailable' && createRefusal.detail?.reason === 'REGISTRY_RATE_LIMITED';
  const preflightStatus =
    eligibilityReference && checkIdentity
      ? (checkedStatus ??
        (registryRefusal || createRefusal?.reason === 'denied' || eligibilityWaiting ? 'failed' : null))
      : null;
  const preflightReady =
    !!localEligibility?.eligible &&
    localEligibility.imageReference === imageReference &&
    !!checkIdentity &&
    localEligibility.allowedCheckSets.some((set) => set.join(',') === checkIdentity) &&
    (preflightStatus === 'ready' || preflightStatus === 'recovered') &&
    !eligibilityBusy &&
    !eligibilityPending;
  const recovering =
    restoredAttempt && attempt.current?.target === imageReference && attempt.current.checks === checkIdentity;
  const acceptedId = useSyncExternalStore(subscribeLateCreateReceipt, () =>
    demo || !eligibilityReference || !checkIdentity
      ? undefined
      : readPendingCreateIntent(
          { subject, generation: epoch },
          { target: eligibilityReference, checks: checkIdentity },
        )?.acceptedScanId,
  );
  const previousReport =
    repeat?.imageReference === imageReference && repeat.checks.join(',') === checkIdentity
      ? undefined
      : acceptedId;
  const onOwnerChange = useCallback(
    (resetDiscoveryInputs: (search?: string) => void) => {
      ++submissionVersion.current;
      setDraftIdentity(sessionIdentity);
      attempt.current = null;
      selectedFromDiscovery.current = false;
      const pending = !demo ? readPendingCreateIntent({ subject, generation: epoch }) : null;

      if (
        pending?.refusal?.reason === 'unavailable' &&
        pending.refusal.detail?.reason === 'REGISTRY_RATE_LIMITED'
      ) {
        blockAutomaticRegistryRetry();
      }

      const draft = initialIdentity === sessionIdentity ? initialDraft : null;
      const restore = pending && ((!repeatId && !draft) || isUnconfirmedCreate(pending));
      setRestoredAttempt(!!restore);
      // Admission cooldowns apply to a new selection too; scanner errors belong to the old target.
      const refusal = pending?.refusal;
      setCreateRefusal(
        refusal && (restore || ('retryAt' in refusal && refusal.retryAt > Date.now())) ? refusal : null,
      );
      clearPreview();
      // Restore only the same revalidated owner's intent or draft, never consent or eligibility.
      const saved = subject ? readSavedTarget(`scan-target-v1:${subject}`) : null;
      const restoredTag =
        !restore && draft && !draft.manualOpen && !draft.target.includes('@')
          ? draft.target.replace(/^registry-1\.docker\.io\//, '')
          : '';
      resetDiscoveryInputs(restoredTag);
      selectedFromDiscovery.current = !!restoredTag;

      if (restore) {
        attempt.current = pending;
        setValue('imageReference', pending.target);
        setValue(
          'checks',
          scanChecks.filter((check) => pending.checks.split(',').includes(check)),
        );
      } else if (repeatId && !draft) {
        setValue('imageReference', repeat?.imageReference ?? '');

        if (repeat) {
          setValue('checks', repeat.checks);
        }
      } else if (draft) {
        setValue('imageReference', draft.target);
        setValue('checks', draft.checks);
        setManualOpen(draft.manualOpen);
      } else if (saved && /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(saved)) {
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
      initialIdentity,
      initialDraft,
      setValue,
      clearPreview,
      blockAutomaticRegistryRetry,
      repeatId,
      repeat,
    ],
  );
  const discovery = useImageDiscovery({
    demo,
    subject,
    epoch,
    sessionIdentity,
    busy,
    onOwnerChange,
    isSubmitting: () => submitting.current,
    onChangeQuery: (navigating) => {
      // Leaving the tag picker detaches its search text from the confirmed address.
      if (navigating) {
        selectedFromDiscovery.current = false;
      } else if (selectedFromDiscovery.current) {
        clearTarget();
      }
    },
  });
  // Start preflight after the discovery owner reset, which clears stale previews.
  useCreateEligibilityPreview(
    preview,
    eligibilityReference,
    checkIdentity,
    recovering,
    submitting,
    preflightStatus === 'failed' || eligibilityWait !== null,
  );
  useEffect(() => {
    if (demo || !subject) {
      return;
    }

    if (!initialDraft || initialIdentity !== sessionIdentity) {
      clearImageScanDraft(subject);
    }
  }, [demo, subject, epoch, sessionIdentity, initialIdentity, initialDraft]);
  useEffect(() => {
    if (demo || !subject || draftIdentity !== sessionIdentity) {
      return;
    }

    const selectedChecks = scanChecks.filter((check) => checkIdentity.split(',').includes(check));
    writeImageScanDraft(subject, epoch, handoffMarker, {
      target: imageReference,
      checks: selectedChecks,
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

    const currentSubject = subject;
    const currentEpoch = epoch;

    return () => {
      const session = scanSession();

      if (
        session.subject !== currentSubject ||
        session.generation !== currentEpoch ||
        !handoffToGitHub.current
      ) {
        clearImageScanDraft(currentSubject);
      } else {
        retainImageScanDraftForTransition(currentSubject, currentEpoch, handoffMarker);
      }
    };
  }, [demo, subject, epoch, handoffMarker]);
  function rememberFormReturn() {
    if (busy || submitting.current || (!demo && !subject)) {
      return;
    }

    const raw = getValues('imageReference');
    const normalized = publicImageReference.safeParse(raw).success ? raw : normalizeDockerHubReference(raw);
    const target = normalized && publicImageReference.safeParse(normalized).success ? normalized : '';
    const selectedChecks = scanChecks.filter((check) => getValues('checks').includes(check));
    const draft = { target, checks: selectedChecks, manualOpen };
    // Tab memory only: Back uses the exact router entry and owner, never a global last image.
    client.setQueryData(returnKey, draft);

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

  function clearTarget() {
    if (busy || submitting.current || !getValues('imageReference')) {
      return;
    }

    ++submissionVersion.current;
    invalidateSelection();
    selectedFromDiscovery.current = false;
    clearAttemptSelection();

    if (subject && !demo) {
      writeSavedTarget(`scan-target-v1:${subject}`, null);
    }

    setValue('imageReference', '');
    clearErrors('imageReference');
  }

  function selectTarget(target: ImageSuggestion, fromDiscovery = false) {
    if (busy || submitting.current || !publicImageReference.safeParse(target.reference).success) {
      return;
    }

    selectedFromDiscovery.current = fromDiscovery;

    if (getValues('imageReference') === target.reference) {
      return;
    }

    ++submissionVersion.current;

    if (subject && !demo) {
      writeSavedTarget(
        `scan-target-v1:${subject}`,
        target.reference.includes('/nginx@') ? target.reference : null,
      );
    }

    invalidateSelection();
    clearAttemptSelection();
    setValue('imageReference', target.reference, { shouldValidate: true });
  }

  function normalizeManualReference(explicit: boolean) {
    if (busy || submitting.current) {
      return;
    }

    const raw = getValues('imageReference');
    const digest = lookupExampleDigest(raw, manualExamples);

    if (digest) {
      if (!explicit) {
        return;
      }

      if ('target' in digest) {
        selectTarget({ ...digest.target, scannable: false });
      } else {
        setFieldError('imageReference', { type: 'manual', message: digest.message }, { shouldFocus: true });
      }

      return;
    }

    const normalized = normalizeDockerHubReference(raw);

    if (!normalized) {
      if (explicit) {
        setFieldError(
          'imageReference',
          {
            type: 'manual',
            message: imageReferenceError,
          },
          { shouldFocus: true },
        );
      }

      return;
    }

    if (normalized !== raw) {
      selectTarget({ label: 'Введённый адрес', reference: normalized, scannable: false });
    } else if (explicit) {
      selectedFromDiscovery.current = false;
      clearErrors('imageReference');
    }
  }

  const { localSelected, localCheckSets } = deriveScanCreateSelection({
    localEligibility,
    imageReference,
  });

  function submit(values: FormValues, action: 'launch' | 'recheck') {
    return submitScanCreate(values, action, {
      demo,
      live,
      navigate,
      form: {
        repeatFromReport: repeat,
        getValues,
        newAfterReceipt: previousReport,
        clearDraft: (target) => {
          client.removeQueries({ queryKey: returnKey, exact: true });

          if (!demo && subject) {
            discardImageScanDraftForTarget(subject, epoch, target);
          }
        },
      },
      eligibility: {
        requestFresh,
        consumeReadyPreview,
        publishPreview,
        recordPreflightFailure,
        eligibilityBusy,
        eligibilityAccessError,
        recordAccessDenial,
        eligibilityWaiting,
        blockAutomaticRegistryRetry,
      },
      submission: {
        busy,
        admissionWaiting,
        refs: { submitting, attempt, submissionVersion },
        setSubmissionPhase,
        setCreateRefusal,
      },
    });
  }

  function clearAttemptSelection() {
    attempt.current = null;
    setRestoredAttempt(false);
    setCreateRefusal((previous) =>
      previous && 'retryAt' in previous && previous.retryAt > Date.now() ? previous : null,
    );
  }

  function changeChecks() {
    ++submissionVersion.current;
    invalidateSelection();
    clearAttemptSelection();

    if (!getValues('checks').length) {
      setFieldError('checks', { type: 'required', message: 'Выберите хотя бы одну проверку' });
    } else {
      clearErrors('checks');
    }
  }

  return {
    demo,
    previousReport,
    rememberFormReturn,
    repeatNotice: previousReport
      ? 'Предыдущий запуск подтверждён.'
      : recovering && initialIntent && !isUnconfirmedCreate(initialIntent)
        ? 'Восстановлены адрес и набор проверок после отказа в запуске.'
        : recovering && initialIntent
          ? 'Результат предыдущего запуска неизвестен. Проверьте историю.'
          : initialDraft
            ? undefined
            : repeat
              ? 'Из отчёта перенесены адрес и набор проверок. Проверьте выбор и запустите проверку.'
              : repeatId
                ? 'Параметры отчёта недоступны. Выберите образ и проверки заново.'
                : undefined,
    live: !!live,
    busy,
    submissionPhase,
    ...discovery,
    imageReference,
    clearTarget,
    errors,
    manualReference: register('imageReference', {
      onChange: () => {
        ++submissionVersion.current;
        invalidateSelection();
        selectedFromDiscovery.current = false;

        if (subject && !demo) {
          writeSavedTarget(`scan-target-v1:${subject}`, null);
        }

        clearAttemptSelection();

        if (errors.imageReference) {
          clearErrors('imageReference');
        }
      },
      onBlur: () => normalizeManualReference(false),
    }),
    checkRegistrations: localSelected
      ? null
      : {
          secret: register('checks', { onChange: changeChecks }),
          sbom: register('checks', { onChange: changeChecks }),
          vuln: register('checks', { onChange: changeChecks }),
          config: register('checks', { onChange: changeChecks }),
        },
    localSelected,
    localCheckSets,
    savedCheckTemplate,
    savedCheckTemplateFailed: savedCheckTemplatePersistence.failed,
    onRetrySaveCheckTemplate: savedCheckTemplatePersistence.retry,
    onSaveCheckTemplate: () => {
      if (busy || !canonicalSelected.length) {
        return;
      }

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
    creationError:
      createRefusal === initialIntent?.refusal
        ? ''
        : createRefusal?.reason === 'denied'
          ? 'Запуск отклонён. Нет доступа к сканированию.'
          : createRefusal?.reason === 'unavailable'
            ? `${refusalLabel} ${createRefusal.detail ? failureDetailMessage(createRefusal.detail, 'create') : 'Сканер недоступен.'}`
            : '',
    preflightStatus,
    preflightReady,
    restoredAttempt,
    manualOpen,
    onManualOpenChange: setManualOpen,
    imageHandoffMarker: handoffMarker,
    prepareImageHandoff,
    wait,
    waitLabel,
    waitSeconds,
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
      const action = preflightStatus === 'failed' ? 'recheck' : 'launch';
      void handleSubmit((values) => {
        if (submissionVersion.current === version) {
          return submit(values, action);
        }
      })();
    },
    selectTarget,
    normalizeManualReference,
    validateManualSelection: () => {
      if (
        !getValues('imageReference') ||
        publicImageReference.safeParse(getValues('imageReference')).success
      ) {
        return true;
      }

      normalizeManualReference(true);

      return publicImageReference.safeParse(getValues('imageReference')).success;
    },
    onManualKeyDown: (event) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) {
        return;
      }

      event.preventDefault();
      normalizeManualReference(true);
    },
    onCheckSetChange: (set) => {
      const canonical = scanChecks.filter((check) => set.includes(check));
      const identity = canonical.join(',');

      if (
        !identity ||
        identity === canonicalSelected.join(',') ||
        (localSelected && !localCheckSets.some((allowed) => allowed.join(',') === identity))
      ) {
        return;
      }

      changeChecks();
      setValue('checks', canonical, { shouldValidate: true });
    },
  };
}
