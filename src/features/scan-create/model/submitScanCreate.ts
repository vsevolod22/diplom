import type { RefObject } from 'react';
import type { UseFormGetValues } from 'react-hook-form';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { acknowledgePendingCreateIntent, readPendingCreateIntent, rememberPendingCreateIntent, type PendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { eligibilitySchema, failureDetailMessage, type FormValues } from '../scanCreateSchema';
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
  eligibility: Pick<ReturnType<typeof useCreateEligibility>, 'requestFresh' | 'localEligibility' | 'eligibilityAccessError' | 'clearPreview' | 'recordAccessDenial'> & {
    selectionEligible: boolean | undefined;
    recoveryEligible: boolean;
    eligibilityWaiting: boolean;
  };
  submission: {
    busy: boolean;
    restoredAttempt: boolean;
    admissionWaiting: boolean;
    refs: {
      submitting: RefObject<boolean>;
      attempt: RefObject<PendingCreateIntent | null>;
      submissionVersion: RefObject<number>;
    };
    setRestoredAttempt: (restored: boolean) => void;
    setSubmissionPhase: (phase: ScanCreateViewProps['submissionPhase']) => void;
    setAdmissionWait: (wait: ScanWait) => void;
    setError: (message: string) => void;
  };
  navigate: (path: string) => void;
};

export async function submitScanCreate(values: FormValues, { demo, live, form, eligibility, submission, navigate }: CreateSubmissionContext) {
  const { confirmed, getValues, clearConfirmation } = form;
  const { requestFresh, localEligibility, eligibilityAccessError, clearPreview, recordAccessDenial, selectionEligible, recoveryEligible, eligibilityWaiting } = eligibility;
  const {
    busy, restoredAttempt, admissionWaiting, refs: { submitting, attempt, submissionVersion },
    setRestoredAttempt, setSubmissionPhase, setAdmissionWait, setError,
  } = submission;
  if (demo || !live || !confirmed || busy || submitting.current || eligibilityAccessError !== null || !recoveryEligible) return;

  const [, epoch, subject] = live.scope;
  const selected = scanChecks.filter(check => values.checks.includes(check));
  const checkIdentity = selected.join(',');
  const retained = readPendingCreateIntent({ subject, generation: epoch }, { target: values.imageReference, checks: checkIdentity });
  if (retained && retained.key !== attempt.current?.key) {
    attempt.current = retained;
    setRestoredAttempt(true); clearConfirmation(); clearPreview();
    setError('Для этой цели сохранён неподтверждённый запуск. Проверьте допуск вручную и подтвердите повтор с прежним ключом.');
    return;
  }
  const eligible = selectionEligible && localEligibility?.imageReference === values.imageReference;
  const sameAttempt = attempt.current?.target === values.imageReference && attempt.current?.checks === checkIdentity;
  if (admissionWaiting || eligibilityWaiting && !sameAttempt) return;
  if (!eligible && !sameAttempt) { clearConfirmation(); setError('Выберите цель с подтверждённым серверным допуском.'); return; }
  const version = submissionVersion.current;
  const current = () => {
    const session = scanSession();
    return submissionVersion.current === version && session.subject === live.scope[2] && session.generation === live.scope[1] &&
      getValues('imageReference') === values.imageReference && scanChecks.filter(check => getValues('checks').includes(check)).join(',') === checkIdentity;
  };
  if (!current()) return;
  submitting.current = true;
  setError('');
  try {
    if (!sameAttempt || restoredAttempt) {
      if (requestFresh) setSubmissionPhase('rechecking');
      const result = requestFresh ? eligibilitySchema.parse(await requestFresh(values.imageReference, selected, current)) : null;
      if (!current()) return;
      if (!result?.eligible || result.imageReference !== values.imageReference ||
        !result.allowedCheckSets.some(set => set.join(',') === checkIdentity)) {
        clearConfirmation();
        setError(result?.failureDetail ? `${failureDetailMessage(result.failureDetail)} Новый запрос запуска не отправлен.` : 'Сервер пока не разрешает запуск. Новый запрос запуска не отправлен.');
        return;
      }
      if (!sameAttempt) attempt.current = { target: values.imageReference, checks: checkIdentity, key: crypto.randomUUID() };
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
    // A stale receipt must not consume the intent that a later form could replay.
    if (current()) {
      acknowledgePendingCreateIntent(sentSession, sentIntent.key);
      navigate(`/scans/${encodeURIComponent(receipt.scanId)}`);
    }
  } catch (reason) {
    if (!current()) return;
    if (reason instanceof ScanAccessError) {
      recordAccessDenial(reason.status);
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
