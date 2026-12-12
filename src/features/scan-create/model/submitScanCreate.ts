import type { RefObject } from 'react';
import type { UseFormGetValues } from 'react-hook-form';
import { toast } from 'sonner';
import { announceLaunch } from '@/features/scan-notifications/events';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { acknowledgePendingCreateIntent, readPendingCreateIntent, rememberPendingCreateIntent, type PendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { failureDetailMessage, type FormValues } from '../scanCreateSchema';
import { imageFailureMessage } from './imageFailureMessage';
import type { useCreateEligibility } from './useCreateEligibility';
import type { ScanCreateViewProps } from './viewTypes';

type CreateSubmissionContext = {
  demo: boolean;
  live: LiveContext | null;
  form: {
    confirmed: boolean;
    getValues: UseFormGetValues<FormValues>;
    clearConfirmation: () => void;
  };
  eligibility: Pick<ReturnType<typeof useCreateEligibility>,
    'requestFresh' | 'consumeReadyPreview' | 'eligibilityAccessError' | 'eligibilityBusy' | 'recordAccessDenial'> & {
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
    setAdmissionWait: (wait: ScanWait | null) => void;
  };
  navigate: (path: string) => void;
};

export async function submitScanCreate(values: FormValues, { demo, live, form, eligibility, submission, navigate }: CreateSubmissionContext) {
  const { confirmed, getValues, clearConfirmation } = form;
  const { requestFresh, consumeReadyPreview, eligibilityAccessError, eligibilityBusy, recordAccessDenial, eligibilityWaiting } = eligibility;
  const {
    busy, admissionWaiting, refs: { submitting, attempt, submissionVersion },
    setSubmissionPhase, setAdmissionWait,
  } = submission;
  if (
    demo || !live || !confirmed || busy || submitting.current || !requestFresh ||
    eligibilityAccessError === 401 || eligibilityBusy || eligibilityWaiting || admissionWaiting
  ) return;

  const [, epoch, subject] = live.scope;
  const selected = scanChecks.filter(check => values.checks.includes(check));
  const checkIdentity = selected.join(',');
  const retained = readPendingCreateIntent({ subject, generation: epoch }, { target: values.imageReference, checks: checkIdentity });
  const replay = retained ?? (
    attempt.current?.target === values.imageReference && attempt.current.checks === checkIdentity
      ? attempt.current
      : null
  );
  const version = submissionVersion.current;
  const current = () => {
    const session = scanSession();
    return submissionVersion.current === version && session.subject === live.scope[2] && session.generation === live.scope[1] &&
      getValues('imageReference') === values.imageReference && scanChecks.filter(check => getValues('checks').includes(check)).join(',') === checkIdentity;
  };
  if (!current()) return;
  submitting.current = true;
  toast.dismiss('scan-launch');
  setAdmissionWait(null);
  let createRequested = false;
  try {
    // The preview saves a redundant read. The create endpoint still validates
    // the current image, policy, and admission before it enqueues any work.
    const previewReady = consumeReadyPreview(values.imageReference, checkIdentity);
    if (replay || eligibilityAccessError !== null || !previewReady) {
      setSubmissionPhase('rechecking');
      const result = await requestFresh(values.imageReference, selected, current);
      if (!current()) return;
      if (!result.eligible || result.imageReference !== values.imageReference ||
        !result.allowedCheckSets.some(set => set.join(',') === checkIdentity)) {
        clearConfirmation();
        toast.error(result.failureDetail
          ? failureDetailMessage(result.failureDetail)
          : 'Выбранные проверки недоступны. Запрос запуска не отправлен.', { id: 'scan-launch' });
        return;
      }
    }
    const sentIntent = replay ?? { target: values.imageReference, checks: checkIdentity, key: crypto.randomUUID() };
    attempt.current = sentIntent;
    const sentSession = { subject, generation: epoch };
    if (!rememberPendingCreateIntent(sentSession, sentIntent)) {
      toast.error('Не удалось сохранить запрос для повтора. Запуск не отправлен.', { id: 'scan-launch' });
      return;
    }
    setSubmissionPhase('launching');
    createRequested = true;
    const receipt = await live.transport.create({ imageReference: values.imageReference, scope: 'image', checks: selected, idempotencyKey: sentIntent.key });
    // A stale receipt must not consume the intent that a later form could replay.
    if (current()) {
      acknowledgePendingCreateIntent(sentSession, sentIntent.key);
      announceLaunch('image', receipt.scanId);
      navigate(`/scans/${encodeURIComponent(receipt.scanId)}`);
    }
  } catch (reason) {
    if (!current()) return;
    if (reason instanceof ScanAccessError) {
      recordAccessDenial(reason.status);
    } else if (reason instanceof ScanHttpError && reason.status === 400) {
      toast.error('Скан не создан. Проверьте адрес образа и набор проверок.', { id: 'scan-launch' });
    } else if (reason instanceof ScanHttpError && reason.status === 429) {
      if (reason.code === 'SCAN_CAPACITY') {
        setAdmissionWait({ until: Date.now() + (reason.retryAfterSeconds ?? 60) * 1000, reason: 'admission' });
      } else if (createRequested) {
        toast.error('Слишком много запросов.', { id: 'scan-launch' });
      }
    } else if (reason instanceof ScanHttpError && reason.code === 'IDEMPOTENCY_CONFLICT') {
      toast.error('Параметры запроса изменились. Обновите страницу.', { id: 'scan-launch' });
    } else {
      const failureMessage = imageFailureMessage(reason);
      if (createRequested) {
        clearConfirmation();
        toast.error(failureMessage ? `Запуск не подтверждён. ${failureMessage}` : 'Запуск не подтверждён.', { id: 'scan-launch' });
      } else {
        toast.error(failureMessage ?? 'Не удалось проверить доступность. Запрос запуска не отправлен.', { id: 'scan-launch' });
      }
    }
  } finally {
    submitting.current = false;
    if (scanSession().subject === subject && scanSession().generation === epoch) setSubmissionPhase(null);
  }
}
