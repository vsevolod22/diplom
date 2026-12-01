import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ScanCreateViewProps } from './ScanCreateView';
import { focusScanCreateStep } from './focusScanCreateStep';
import { discoveryRepositories, deriveScanCreateSelection, eligibilitySchema, searchPageSchema, formSchema, failureDetailMessage, pinnedExample, type FormValues, type ImageSuggestion } from './scanCreateSchema';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { scanSession } from '@/shared/api/auth/scanSession';
import { acknowledgePendingCreateIntent, readPendingCreateIntent, rememberPendingCreateIntent, type PendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';
import { EligibilityClient, type ScanWait } from '@/shared/api/scans/eligibilityClient';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { parseImageFailureDetail } from '@/shared/api/scans/imageFailure';
import { lookupExampleDigest, normalizeDockerHubReference, OLDER_IMAGE_PRESETS, repositoryFromReference, tagFromReference, validDiscoveryQuery } from '@/pages/scans/imageSelection';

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

function imageFailureMessage(error: unknown): string | null {
  if (!(error instanceof ScanHttpError) || !('failureDetail' in error) || error.failureDetail === undefined) return null;
  try {
    return failureDetailMessage(parseImageFailureDetail(error.failureDetail));
  } catch {
    // Malformed optional detail is not evidence. Keep the generic error and all existing retry gates.
    return null;
  }
}

type FocusActivation = { element: HTMLButtonElement; keyboard: boolean; moved: boolean; stop: () => void };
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
  const [search, setSearch] = useState('');
  const [repository, setRepository] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const pickerInput = useRef<HTMLInputElement>(null);
  const focusPicker = useRef(false);
  const [suggestions, setSuggestions] = useState<ImageSuggestion[]>([]);
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'ready' | 'error' | 'expired'>('idle');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageState, setPageState] = useState<'more-available' | 'terminal' | 'quota-exhausted' | null>(null);
  const [pageRequest, setPageRequest] = useState(0);
  const searchGeneration = useRef(0);
  const loadedSuggestions = useRef<ImageSuggestion[]>([]);
  const restarting = useRef(false);
  const [retainedResults, setRetainedResults] = useState(false);
  const discoveryStatus = useRef<HTMLParagraphElement>(null);
  const restartButton = useRef<HTMLButtonElement>(null);
  const activatedControl = useRef<FocusActivation | null>(null);
  const focusHandoff = useRef<{ activation: FocusActivation; generation: number; subject: string; epoch: number } | null>(null);
  const discovery = useRef<{ generation: string; cursor: string | null; identity: string; query: string; repository: string | null; pages: number }>({ generation: '', cursor: null, identity: '', query: '', repository: null, pages: 0 });
  const [confirmed, setConfirmed] = useState(false);
  const [submissionPhase, setSubmissionPhase] = useState<ScanCreateViewProps['submissionPhase']>(null);
  const busy = submissionPhase !== null;
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const selectedTarget = useRef<ImageSuggestion | null>(null);
  const [localEligibility, setLocalEligibility] = useState<z.infer<typeof eligibilitySchema> | null>(null);
  const [eligibilityBusy, setEligibilityBusy] = useState(false);
  const [eligibilityPending, setEligibilityPending] = useState(false);
  const [eligibilityRefresh, setEligibilityRefresh] = useState(0);
  const manualEligibilityRefresh = useRef(false);
  const [eligibilityAccessError, setEligibilityAccessError] = useState<401 | 403 | null>(null);
  const savedIdentity = useRef('');
  const attempt = useRef<PendingCreateIntent | null>(initialIntent);
  const [restoredAttempt, setRestoredAttempt] = useState(!!initialIntent);
  const [recoveryApproval, setRecoveryApproval] = useState('');
  // Changing back to the same values must not revive a preflight for an earlier consent.
  const submissionVersion = useRef(0);
  const [eligibilityWait, setEligibilityWait] = useState<ScanWait | null>(null);
  const [admissionWait, setAdmissionWait] = useState<ScanWait | null>(null);
  const [eligibilityError, setEligibilityError] = useState('');
  const eligibilityClient = useMemo(() => subject && !demo ? new EligibilityClient(
    () => scanSession().subject === subject && scanSession().generation === epoch, wait => {
      setEligibilityWait(wait);
      setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
    }) : null, [subject, epoch, demo]);
  useEffect(() => {
    eligibilityClient?.activate();
    manualEligibilityRefresh.current = false;
    setEligibilityAccessError(null);
    setLocalEligibility(null); setEligibilityWait(null); setAdmissionWait(null); setEligibilityError(''); setError(''); setSubmissionPhase(null);
    return () => eligibilityClient?.retire();
  }, [eligibilityClient]);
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
  useEffect(() => {
    setRecoveryApproval('');
    setEligibilityPending(false);
    if (!eligibilityClient || !eligibilityReference) {
      setLocalEligibility(null); setEligibilityBusy(false);
      return;
    }
    if (restoredAttempt && !manualEligibilityRefresh.current) {
      setEligibilityBusy(false);
      return;
    }
    let mounted = true;
    const current = () => mounted && scanSession().subject === subject && scanSession().generation === epoch;
    setEligibilityBusy(true);
    setLocalEligibility(previous => previous?.imageReference === eligibilityReference ? { ...previous, eligible: false } : null);
    const timer = window.setTimeout(async () => {
      try {
        const validate = (value: unknown) => {
          const result = eligibilitySchema.parse(value);
          if (result.imageReference !== eligibilityReference || result.eligible &&
            !result.allowedCheckSets.some(set => set.join(',') === (checkIdentity || 'secret'))) throw new Error('Eligibility identity mismatch');
          return result;
        };
        const manual = manualEligibilityRefresh.current;
        manualEligibilityRefresh.current = false;
        const selectedChecks = checkIdentity ? checkIdentity.split(',') : ['secret'];
        setEligibilityPending(true);
        const result = manual
          ? await eligibilityClient.retryAuthorization(eligibilityReference, selectedChecks, validate, current)
          : validate(await eligibilityClient.request(eligibilityReference, selectedChecks, false, current));
        if (current()) {
          setLocalEligibility(result); setEligibilityError('');
          if (manual && result.eligible) setRecoveryApproval(JSON.stringify([epoch, eligibilityReference, checkIdentity]));
          setEligibilityAccessError(previous => manual && previous === 403 ? null : previous);
        }
      } catch (reason) {
        if (!current()) return;
        if (reason instanceof ScanAccessError) setEligibilityAccessError(reason.status);
        if (reason instanceof ScanHttpError && reason.status === 429) {
          setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
        } else {
          setLocalEligibility(null);
          setEligibilityError(imageFailureMessage(reason) ?? (reason instanceof ScanAccessError ? reason.status === 401 ? 'Сессия недействительна. Войдите заново.' : 'Аккаунту не выдан доступ к сканированию.' : 'Не удалось проверить доступность. Повторите проверку вручную.'));
        }
      }
      finally {
        if (current()) {
          setEligibilityPending(false);
          setEligibilityBusy(false);
        }
      }
    }, 150);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [eligibilityClient, subject, epoch, eligibilityReference, checkIdentity, eligibilityRefresh, restoredAttempt]);
  useEffect(() => {
    const refresh = () => { if (!restoredAttempt && eligibilityClient?.focusAllowed()) setEligibilityRefresh(value => value + 1); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [eligibilityClient, restoredAttempt]);
  useEffect(() => {
    const query = repository === null ? search.trim().replace(/ +/g, ' ') : tagFilter;
    const generation = ++searchGeneration.current;
    const activation = activatedControl.current;
    activatedControl.current = null;
    const identity = sessionIdentity;
    if (discovery.current.identity !== identity) {
      ++submissionVersion.current;
      setRepository(null); setTagFilter(''); setSearch('');
      setConfirmed(false); attempt.current = null; selectedTarget.current = null;
      const pending = !demo ? readPendingCreateIntent({ subject, generation: epoch }) : null;
      setRestoredAttempt(!!pending);
      setLocalEligibility(null);
      // Restore only the same revalidated owner's intent, never consent or eligibility.
      const saved = subject ? readSavedTarget(`scan-target-v1:${subject}`) : null;
      if (pending) {
        setEligibilityBusy(false);
        attempt.current = pending;
        setValue('imageReference', pending.target);
        setValue('checks', scanChecks.filter(check => pending.checks.split(',').includes(check)));
      } else if (saved && /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(saved)) {
        selectedTarget.current = { label: 'Сохранённая закреплённая цель', reference: saved, scannable: false };
        setValue('imageReference', saved);
      } else setValue('imageReference', '');
    }
    const sameSearch = discovery.current.identity === identity && discovery.current.query === query && discovery.current.repository === repository;
    const append = pageRequest > 0 && discovery.current.cursor !== null && sameSearch;
    const restart = restarting.current && sameSearch;
    restarting.current = false;
    if (!append) {
      discovery.current = { generation: restart ? discovery.current.generation : crypto.randomUUID(), cursor: null, identity, query, repository, pages: 0 };
      loadedSuggestions.current = [];
      if (!restart) { setSuggestions([]); setRetainedResults(false); }
      setNextCursor(null); setPageState(null);
    }
    if (demo || !subject || !validDiscoveryQuery(query, repository)) {
      setSuggestions([]);
      setSearchState('idle');
      activation?.stop();
      return;
    }
    setSearchState('loading');
    const controller = new AbortController();
    const current = () => {
      const session = scanSession();
      return searchGeneration.current === generation && !controller.signal.aborted && session.generation === epoch && session.subject === subject;
    };
    const cursor = append ? discovery.current.cursor : null;
    const serverGeneration = discovery.current.generation;
    const handoff = () => {
      if (current() && activation) focusHandoff.current = { activation, generation, subject, epoch };
    };
    if (restart) handoff();
    let deadline: number | undefined;
    const timer = window.setTimeout(async () => {
      if (!current()) return;
      try {
        const response = await Promise.race([
          fetch(`/api/v1/browser/scans/images?q=${encodeURIComponent(query)}${repository ? `&repository=${encodeURIComponent(repository)}` : ''}&generation=${encodeURIComponent(serverGeneration)}${cursor ? `&cursor=${cursor}` : ''}`, {
            credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: controller.signal, headers: { accept: 'application/json' },
          }).then(async response => ({ ok: response.ok, status: response.status, data: await response.json() as unknown })),
          new Promise<never>((_, reject) => {
            deadline = window.setTimeout(() => reject(new Error('Image catalog read timed out')), 15_000);
          }),
        ]);
        if (!response.ok) {
          let code: unknown;
          try { code = z.object({ errorCode: z.string().max(64) }).parse(response.data).errorCode; } catch { /* Never display upstream error details. */ }
          if (!current()) return;
          discovery.current.cursor = null;
          setNextCursor(null); setPageState(null); setRetainedResults(true);
          setSearchState(response.status === 410 && code === 'IMAGE_SEARCH_EXPIRED' ? 'expired' : 'error');
          handoff();
          return;
        }
        const page = searchPageSchema.parse(response.data);
        if (page.items.some(item => !repositoryFromReference(item.reference) || repository !== null &&
          (item.kind !== 'tag' || !item.tagConfirmed || tagFromReference(item.reference) === null || repositoryFromReference(item.reference) !== repository)))
          throw new Error('Discovery repository mismatch');
        if (!current()) return;
        const merged = [...new Map([...(append ? loadedSuggestions.current : []), ...page.items].map(item => [item.reference, item])).values()];
        if (page.pages !== (append ? discovery.current.pages + 1 : 1) || page.loaded !== merged.length || (page.state === 'more-available' && page.pages >= 5)) throw new Error('Invalid page sequence');
        setSuggestions(merged);
        loadedSuggestions.current = merged;
        discovery.current.pages = page.pages;
        setNextCursor(page.nextCursor); setPageState(page.state);
        discovery.current.cursor = page.nextCursor;
        setRetainedResults(false);
        setSearchState('ready');
        handoff();
      } catch {
        if (current()) {
          discovery.current.cursor = null;
          setNextCursor(null); setPageState(null); setRetainedResults(true); setSearchState('error');
          handoff();
        }
      } finally {
        window.clearTimeout(deadline);
        controller.abort();
      }
    }, append ? 0 : 350);
    return () => { controller.abort(); window.clearTimeout(timer); window.clearTimeout(deadline); activation?.stop(); };
  }, [search, repository, tagFilter, demo, subject, epoch, sessionIdentity, pageRequest, setValue]);
  useLayoutEffect(() => {
    if (!focusPicker.current) return;
    focusPicker.current = false;
    focusScanCreateStep(pickerInput.current);
  }, [repository]);
  useLayoutEffect(() => {
    const pending = focusHandoff.current;
    if (!pending) return;
    focusHandoff.current = null;
    const { activation } = pending;
    // A surviving control is still disabled during the loading commit.
    if (activation.element.isConnected && activation.element.disabled && searchState === 'loading') {
      focusHandoff.current = pending;
      return;
    }
    activation.stop();
    const session = scanSession();
    if (pending.generation !== searchGeneration.current || session.subject !== pending.subject || session.generation !== pending.epoch || activation.moved) return;
    const active = document.activeElement;
    if (active !== activation.element && active !== document.body) return;
    if (!activation.element.isConnected) {
      (restartButton.current ?? discoveryStatus.current)?.focus({ preventScroll: true });
    } else if (activation.keyboard && !activation.element.disabled && active === document.body) {
      activation.element.focus({ preventScroll: true });
    }
  }, [searchState, nextCursor]);
  function captureActivation(element: HTMLButtonElement, keyboard: boolean) {
    activatedControl.current?.stop();
    activatedControl.current = null;
    if (document.activeElement !== element) return;
    const activation: FocusActivation = { element, keyboard, moved: false, stop: () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    } };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== element && event.target !== document.body) activation.moved = true;
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Tab') activation.moved = true; };
    const onPointer = () => { activation.moved = true; };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    activatedControl.current = activation;
  }
  function restartSearch(element: HTMLButtonElement) {
    ++searchGeneration.current;
    captureActivation(element, false);
    discovery.current = { ...discovery.current, generation: crypto.randomUUID(), cursor: null, pages: 0 };
    loadedSuggestions.current = [];
    restarting.current = true;
    setRetainedResults(true); setNextCursor(null); setPageState(null);
    setPageRequest(value => value + 1);
  }
  function changeDiscovery(nextRepository: string | null, nextQuery: string, navigateStep = false) {
    if (busy || submitting.current) return;
    if (!navigateStep && nextRepository === repository && nextQuery === (repository ? tagFilter : search)) return;
    ++searchGeneration.current;
    discovery.current.cursor = null;
    restarting.current = false;
    setSuggestions([]); setNextCursor(null); setPageState(null); setPageRequest(0); setSearchState('idle'); setRetainedResults(false);
    setRepository(nextRepository);
    if (nextRepository === null) setSearch(nextQuery); else setTagFilter(nextQuery);
    if (navigateStep) {
      ++submissionVersion.current;
      setConfirmed(false);
      focusPicker.current = true;
    }
  }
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
  const repositories = discoveryRepositories(suggestions);
  const { localSelected, localCheckSets, selectionEligible, recoveryEligible } = deriveScanCreateSelection({
    localEligibility, imageReference, eligibilityBusy, checkIdentity, restoredAttempt, recoveryApproval, epoch,
  });
  const samePendingAttempt = attempt.current?.target === imageReference && attempt.current?.checks === checkIdentity;

  async function create(values: FormValues) {
    if (demo || !live || !confirmed || busy || submitting.current || eligibilityAccessError !== null || !recoveryEligible) return;
    const retained = readPendingCreateIntent({ subject, generation: epoch }, {
      target: values.imageReference, checks: scanChecks.filter(check => values.checks.includes(check)).join(','),
    });
    if (retained && retained.key !== attempt.current?.key) {
      attempt.current = retained;
      setRestoredAttempt(true); setConfirmed(false); setLocalEligibility(null);
      setError('Для этой цели сохранён неподтверждённый запуск. Проверьте допуск вручную и подтвердите повтор с прежним ключом.');
      return;
    }
    const eligible = selectionEligible && localEligibility?.imageReference === values.imageReference;
    const sameAttempt = attempt.current?.target === values.imageReference && attempt.current?.checks === scanChecks.filter(check => values.checks.includes(check)).join(',');
    if (admissionWaiting || eligibilityWaiting && !sameAttempt) return;
    if (!eligible && !sameAttempt) { setConfirmed(false); setError('Выберите цель с подтверждённым серверным допуском.'); return; }
    const selected = scanChecks.filter(check => values.checks.includes(check));
    const version = submissionVersion.current;
    const current = () => {
      const session = scanSession();
      return submissionVersion.current === version && session.subject === live.scope[2] && session.generation === live.scope[1] &&
        getValues('imageReference') === values.imageReference && scanChecks.filter(check => getValues('checks').includes(check)).join(',') === selected.join(',');
    };
    if (!current()) return;
    submitting.current = true;
    setError('');
    try {
      if (!sameAttempt || restoredAttempt) {
        if (eligibilityClient) setSubmissionPhase('rechecking');
        const result = eligibilityClient ? eligibilitySchema.parse(await eligibilityClient.request(values.imageReference, selected, true, current)) : null;
        if (!current()) return;
        if (!result?.eligible || result.imageReference !== values.imageReference ||
          !result.allowedCheckSets.some(set => set.join(',') === selected.join(','))) {
          setConfirmed(false);
          setError(result?.failureDetail ? `${failureDetailMessage(result.failureDetail)} Новый запрос запуска не отправлен.` : 'Сервер пока не разрешает запуск. Новый запрос запуска не отправлен.');
          return;
        }
        if (!sameAttempt) attempt.current = { target: values.imageReference, checks: selected.join(','), key: crypto.randomUUID() };
      }
      if (!current() || !attempt.current) return;
      const sentIntent = attempt.current;
      const sentSession = { subject, generation: epoch };
      if (!rememberPendingCreateIntent(sentSession, sentIntent)) {
        setError('Не удалось сохранить безопасный повтор: слишком много неподтверждённых запусков или сессия изменилась. Проверьте список сканов; новый запрос не отправлен.');
        return;
      }
      setSubmissionPhase('launching');
      const receipt = await live.transport.create({ imageReference: values.imageReference, scope: 'image', checks: selected, idempotencyKey: sentIntent.key });
      if (current()) {
        acknowledgePendingCreateIntent(sentSession, sentIntent.key);
        navigate(`/scans/${encodeURIComponent(receipt.scanId)}`);
      }
    } catch (reason) {
      if (!current()) return;
      if (reason instanceof ScanAccessError) {
        setEligibilityAccessError(reason.status);
        setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
        setError(reason.status === 403 ? 'Аккаунту не выдан доступ к сканированию. Проверьте разрешение на странице аккаунта.' : 'Сессия недействительна. Войдите заново.');
      } else if (reason instanceof ScanHttpError && reason.status === 400) {
        setError('Сервер отклонил цель или параметры сканирования. Скан не создан.');
      } else if (reason instanceof ScanHttpError && reason.status === 429) {
        if (reason.code === 'SCAN_CAPACITY') {
          setAdmissionWait({ until: Date.now() + (reason.retryAfterSeconds ?? 60) * 1000, reason: 'admission' });
          setError('Сервер пока не принимает новый запуск. Скан не создан; повтор возможен вручную после ожидания.');
        } else setError('Сервер ограничил проверку допуска. Цель и проверки сохранены; повтор возможен вручную после ожидания.');
      } else if (reason instanceof ScanHttpError && reason.status === 503) {
        setError('Сервис проверки или хранилище образов сейчас недоступны. Запуск не подтверждён; проверьте список перед повтором.');
      } else if (reason instanceof ScanHttpError && reason.code === 'IDEMPOTENCY_CONFLICT') {
        setError('Параметры повторного запуска изменились. Обновите страницу перед новой попыткой.');
      } else {
        setError('Не удалось подтвердить запуск. Проверьте список перед повтором: результат запроса неизвестен.');
      }
      const failureMessage = imageFailureMessage(reason);
      if (failureMessage) setError(`${failureMessage} Запуск не подтверждён: перед повтором проверьте список проверок.`);
    } finally {
      submitting.current = false;
      if (scanSession().subject === subject && scanSession().generation === epoch) setSubmissionPhase(null);
    }
  }
  return {
    demo,
    live: !!live,
    busy,
    submissionPhase,
    restoredAttempt,
    repository,
    search,
    tagFilter,
    pickerInput,
    suggestions,
    repositories,
    imageReference,
    discoveryStatus,
    restartButton,
    searchState,
    pageState,
    nextCursor,
    retainedResults,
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
    changeDiscovery,
    selectTarget,
    normalizeManualReference,
    onMore: event => {
      captureActivation(event.currentTarget, event.detail === 0);
      setPageRequest(value => value + 1);
    },
    onRestart: event => restartSearch(event.currentTarget),
    onManualKeyDown: event => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      normalizeManualReference(true);
    },
    onCheckSetChange: set => { ++submissionVersion.current; setValue('checks', [...set]); setConfirmed(false); attempt.current = null; setError(''); },
    onConsentChange: event => { ++submissionVersion.current; setConfirmed(event.target.checked); },
    onRefreshEligibility: () => {
      if (submitting.current || eligibilityBusy || eligibilityWaiting || admissionWaiting || eligibilityAccessError === 401) return;
      manualEligibilityRefresh.current = true;
      setEligibilityBusy(true);
      setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
      setConfirmed(false);
      setError('');
      setEligibilityWait(null); setAdmissionWait(null); setEligibilityRefresh(value => value + 1);
    },
  };
}
