import type { RefObject } from 'react';
import type { UseFormGetValues } from 'react-hook-form';
import { toast } from 'sonner';
import { announceLaunch } from '@/features/scan-notifications/events';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { rememberSubmittedImageTag } from '@/features/scans/submittedImageTag';
import { scanSession } from '@/shared/api/auth/scanSession';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import {
  acknowledgePendingCreateIntent,
  isUnconfirmedCreate,
  readPendingCreateIntent,
  recordLateCreateReceipt,
  recordLateCreateRefusal,
  rememberPendingCreateIntent,
  type CreateRefusal,
  type PendingCreateIntent,
} from '@/shared/api/scans/pendingCreateIntent';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import type { FormValues } from '../scanCreateSchema';
import { imageFailureMessage } from './imageFailureMessage';
import type { useCreateEligibility } from './useCreateEligibility';
import type { ScanCreateViewProps } from './viewTypes';

type CreateSubmissionContext = {
  demo: boolean;
  live: LiveContext | null;
  form: {
    repeatFromReport?: FormValues | null;
    newAfterReceipt?: string;
    getValues: UseFormGetValues<FormValues>;
    clearDraft?: (target: string) => void;
  };
  eligibility: Pick<
    ReturnType<typeof useCreateEligibility>,
    | 'requestFresh'
    | 'consumeReadyPreview'
    | 'publishPreview'
    | 'recordPreflightFailure'
    | 'eligibilityAccessError'
    | 'eligibilityBusy'
    | 'recordAccessDenial'
    | 'blockAutomaticRegistryRetry'
  > & {
    eligibilityWaiting: boolean;
  };
  submission: {
    busy: boolean;
    admissionWaiting: boolean;
    refs: {
      submitting: RefObject<boolean>;
      attempt: RefObject<PendingCreateIntent | null>;
      submissionVersion: RefObject<number>;
    };
    setSubmissionPhase: (phase: ScanCreateViewProps['submissionPhase']) => void;
    setCreateRefusal: (refusal: CreateRefusal | null) => void;
  };
  navigate: (path: string) => void;
};

export async function submitScanCreate(
  values: FormValues,
  action: 'launch' | 'recheck',
  { demo, live, form, eligibility, submission, navigate }: CreateSubmissionContext,
) {
  const { repeatFromReport, getValues, clearDraft } = form;
  const {
    requestFresh,
    consumeReadyPreview,
    publishPreview,
    recordPreflightFailure,
    eligibilityAccessError,
    eligibilityBusy,
    recordAccessDenial,
    eligibilityWaiting,
    blockAutomaticRegistryRetry,
  } = eligibility;
  const {
    busy,
    admissionWaiting,
    refs: { submitting, attempt, submissionVersion },
    setSubmissionPhase,
    setCreateRefusal,
  } = submission;

  if (
    demo ||
    !live ||
    busy ||
    submitting.current ||
    !requestFresh ||
    eligibilityAccessError === 401 ||
    eligibilityBusy ||
    eligibilityWaiting ||
    admissionWaiting
  ) {
    return;
  }

  const [, epoch, subject] = live.scope;
  const selected = scanChecks.filter((check) => values.checks.includes(check));
  const checkIdentity = selected.join(',');
  const sentSession = { subject, generation: epoch };
  const selection = { target: values.imageReference, checks: checkIdentity };
  const readReplay = () =>
    readPendingCreateIntent(sentSession, selection) ??
    (attempt.current?.target === selection.target && attempt.current.checks === selection.checks
      ? attempt.current
      : null);
  const replay = readReplay();
  const startingFromReport =
    repeatFromReport?.imageReference === selection.target &&
    scanChecks.filter((check) => repeatFromReport.checks.includes(check)).join(',') === selection.checks;
  const version = submissionVersion.current;
  const sessionIsCurrent = () => {
    const session = scanSession();

    return session.subject === subject && session.generation === epoch;
  };
  const current = () =>
    sessionIsCurrent() &&
    submissionVersion.current === version &&
    getValues('imageReference') === values.imageReference &&
    scanChecks.filter((check) => getValues('checks').includes(check)).join(',') === checkIdentity;

  if (!current()) {
    return;
  }

  const openAccepted = (intent: PendingCreateIntent | null) => {
    if (
      !intent?.acceptedScanId ||
      startingFromReport ||
      intent.acceptedScanId === form.newAfterReceipt ||
      action !== 'launch'
    ) {
      return false;
    }

    clearDraft?.(selection.target);
    navigate(`/scans/${encodeURIComponent(intent.acceptedScanId)}`);

    return true;
  };

  if (openAccepted(replay)) {
    return;
  }

  submitting.current = true;
  toast.dismiss('scan-launch');
  let createRequested = false;
  let submitted: PendingCreateIntent | undefined;
  let uncertain = replay !== null && isUnconfirmedCreate(replay);

  function recordRefusal(refusal: CreateRefusal) {
    const outcome = uncertain ? { ...refusal, priorUnknown: true } : refusal;
    setCreateRefusal(outcome);

    if (!attempt.current) {
      return;
    }

    attempt.current = { ...attempt.current, refusal: outcome };
    rememberPendingCreateIntent(sentSession, attempt.current);
  }

  try {
    // The preview saves a redundant read. The create endpoint still validates
    // the current image, policy, and admission before it enqueues any work.
    const previewReady = consumeReadyPreview(values.imageReference, checkIdentity);

    if (action === 'recheck' || replay || eligibilityAccessError !== null || !previewReady) {
      setSubmissionPhase('rechecking');
      const result = await requestFresh(values.imageReference, selected, current);

      if (!current()) {
        return;
      }

      if (
        !result.eligible ||
        result.imageReference !== values.imageReference ||
        !result.allowedCheckSets.some((set) => set.join(',') === checkIdentity)
      ) {
        if (result.eligible) {
          recordPreflightFailure('Выбранные проверки недоступны.');
        } else {
          publishPreview(result, checkIdentity);
        }

        return;
      }

      if (action === 'recheck') {
        setCreateRefusal(null);
        publishPreview(result, checkIdentity, true);

        return;
      }
    }

    // A receipt can arrive while a different form is rechecking the same intent.
    const latestReplay = readReplay() ?? replay;

    if (openAccepted(latestReplay)) {
      return;
    }

    if (latestReplay?.acceptedScanId) {
      acknowledgePendingCreateIntent(sentSession, latestReplay.key);
    }

    uncertain = latestReplay !== null && isUnconfirmedCreate(latestReplay);
    const sentIntent = {
      ...selection,
      key: latestReplay && !latestReplay.acceptedScanId ? latestReplay.key : crypto.randomUUID(),
    };
    attempt.current = sentIntent;

    if (!rememberPendingCreateIntent(sentSession, sentIntent)) {
      toast.error('Не удалось сохранить запрос для повтора. Запуск не отправлен.', { id: 'scan-launch' });

      return;
    }

    setCreateRefusal(null);
    setSubmissionPhase('launching');
    createRequested = true;
    submitted = sentIntent;
    const receipt = await live.transport.create({
      imageReference: values.imageReference,
      scope: 'image',
      checks: selected,
      idempotencyKey: sentIntent.key,
    });

    // The receipt belongs to the submitted intent even if its form has been closed.
    // Only the form that sent it may navigate; another session must not see the receipt.
    if (!sessionIsCurrent()) {
      return;
    }

    const canNavigate = current();

    if (canNavigate) {
      acknowledgePendingCreateIntent(sentSession, sentIntent.key);
    } else {
      recordLateCreateReceipt(sentSession, sentIntent.key, receipt.scanId);
    }

    clearDraft?.(sentIntent.target);
    rememberSubmittedImageTag(sentSession, receipt.scanId, sentIntent.target);
    announceLaunch('image', receipt.scanId, sentIntent.target);

    if (canNavigate) {
      navigate(`/scans/${encodeURIComponent(receipt.scanId)}`);
    }
  } catch (reason) {
    if (!current()) {
      if (submitted && sessionIsCurrent()) {
        const prior = uncertain ? { priorUnknown: true } : {};

        if (
          reason instanceof ScanHttpError &&
          reason.status === 503 &&
          reason.code === 'SCANNER_UNAVAILABLE'
        ) {
          recordLateCreateRefusal(sentSession, submitted, {
            reason: 'unavailable',
            detail: reason.failureDetail,
            ...prior,
          });
        } else if (reason instanceof ScanAccessError && reason.status === 403) {
          recordLateCreateRefusal(sentSession, submitted, { reason: 'denied', ...prior });
        }
      }

      return;
    }

    if (reason instanceof ScanAccessError) {
      if (createRequested && reason.status === 403) {
        recordRefusal({ reason: 'denied' });
      }

      recordAccessDenial(reason.status, createRequested);
    } else if (createRequested && reason instanceof ScanHttpError && reason.status === 400) {
      if (uncertain) {
        toast.error('Повтор отклонён. Результат первой попытки неизвестен. Проверьте историю.', {
          id: 'scan-launch',
        });

        return;
      }

      if (attempt.current) {
        acknowledgePendingCreateIntent(sentSession, attempt.current.key);
      }

      attempt.current = null;
      toast.error('Скан не создан. Проверьте адрес образа и набор проверок.', { id: 'scan-launch' });
    } else if (createRequested && reason instanceof ScanHttpError && reason.status === 429) {
      recordRefusal({
        reason: reason.code === 'SCAN_CAPACITY' ? 'capacity' : 'rate',
        retryAt: Date.now() + (reason.retryAfterSeconds ?? 60) * 1000,
        localPause: !reason.retryAfterConfirmed,
      });
    } else if (
      createRequested &&
      reason instanceof ScanHttpError &&
      reason.status === 503 &&
      reason.code === 'SCANNER_UNAVAILABLE'
    ) {
      if (reason.failureDetail?.reason === 'REGISTRY_RATE_LIMITED') {
        blockAutomaticRegistryRetry();
      }

      recordPreflightFailure('');
      recordRefusal({ reason: 'unavailable', detail: reason.failureDetail });
    } else if (createRequested && reason instanceof ScanHttpError && reason.code === 'IDEMPOTENCY_CONFLICT') {
      toast.error('Параметры запроса изменились. Обновите страницу.', { id: 'scan-launch' });
    } else if (createRequested) {
      const failureMessage = imageFailureMessage(reason, 'create');
      toast.error(failureMessage ? `Запуск не подтверждён. ${failureMessage}` : 'Запуск не подтверждён.', {
        id: 'scan-launch',
      });
    } else if (!(reason instanceof ScanHttpError && reason.status === 429)) {
      recordPreflightFailure(imageFailureMessage(reason, 'preflight') ?? 'Не удалось проверить доступность.');
    }
  } finally {
    submitting.current = false;

    if (scanSession().subject === subject && scanSession().generation === epoch) {
      setSubmissionPhase(null);
    }
  }
}
