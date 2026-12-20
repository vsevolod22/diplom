import { useState, type RefObject } from 'react';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';

import { ActiveScanHint } from '../ActiveScanHint/ActiveScanHint';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import './ScanCreateConfirmationSection.css';

type ScanCreateConfirmationSectionProps = Pick<
  ScanCreateViewProps,
  | 'demo'
  | 'live'
  | 'busy'
  | 'imageReference'
  | 'errors'
  | 'canonicalSelected'
  | 'eligibilityAccessError'
  | 'eligibilityPending'
  | 'submissionPhase'
  | 'localEligibility'
  | 'eligibilityError'
  | 'creationError'
  | 'preflightStatus'
  | 'restoredAttempt'
  | 'wait'
  | 'waitLabel'
  | 'waitSeconds'
  | 'onPrimaryAction'
  | 'previousReport'
  | 'rememberFormReturn'
> & {
  confirmationTitle: RefObject<HTMLHeadingElement | null>;
  launchWaiting: boolean;
  actionBlocked: boolean;
};

type Readiness =
  | 'checking'
  | 'launching'
  | 'waiting'
  | 'refused'
  | 'error'
  | 'unavailable'
  | 'demo'
  | 'auth'
  | 'empty'
  | 'unchecked'
  | 'ready';

const readinessLabels: Record<Readiness, string> = {
  checking: 'Проверка доступности',
  launching: 'Создание проверки',
  waiting: 'Пауза перед повтором',
  refused: 'Запуск отклонён',
  error: 'Нужно исправить',
  unavailable: 'Доступность не подтверждена',
  demo: 'Демо',
  auth: 'Нужен вход',
  empty: 'Не заполнено',
  unchecked: 'Не проверено',
  ready: 'Готово',
};

export function ScanCreateConfirmationSection({
  demo,
  live,
  busy,
  imageReference,
  errors,
  canonicalSelected,
  eligibilityAccessError,
  eligibilityPending,
  submissionPhase,
  localEligibility,
  eligibilityError,
  creationError,
  preflightStatus,
  restoredAttempt,
  wait,
  waitLabel,
  waitSeconds,
  onPrimaryAction,
  confirmationTitle,
  launchWaiting,
  actionBlocked,
  previousReport,
  rememberFormReturn,
}: ScanCreateConfirmationSectionProps) {
  // Keep a focused action in place when a response or cooldown blocks it.
  const [submitFocused, setSubmitFocused] = useState(false);
  const guard = useClickGuard();
  const checkingAvailability = submissionPhase === 'rechecking' || (eligibilityPending && !launchWaiting);
  const pendingMessage =
    submissionPhase === 'launching'
      ? 'Ждём подтверждения запуска…'
      : checkingAvailability
        ? 'Проверяем доступность…'
        : '';
  const needsRecheck = preflightStatus === 'failed';
  const noLaunch = 'В этой попытке запрос запуска не отправлен.';
  const recoveredMessage = preflightStatus === 'recovered' ? `Доступность подтверждена. ${noLaunch}` : '';
  const showWait =
    !demo &&
    live &&
    !pendingMessage &&
    wait !== null &&
    eligibilityAccessError !== 401 &&
    (launchWaiting || wait.reason === 'admission' || (needsRecheck && !eligibilityError));
  const waitIsAdmission = wait?.reason === 'admission';
  const launchHelp = demo
    ? 'В демо нельзя запустить проверку. Для запуска откройте форму в аккаунте.'
    : !live
      ? 'Для запуска войдите в аккаунт.'
      : '';
  const eligibilityMessage = !demo && live && !pendingMessage && !showWait ? eligibilityError : '';
  const unsupported = eligibilityMessage === 'Образ или набор проверок не поддерживается.';
  const errorMessage = !pendingMessage && !showWait ? eligibilityMessage || creationError : '';
  useErrorToast(errorMessage);
  const launchDescription = showWait
    ? launchWaiting
      ? 'scan-launch-wait-reason scan-launch-wait-countdown'
      : launchHelp
        ? 'scan-launch-wait-reason scan-launch-help'
        : 'scan-launch-wait-reason'
    : pendingMessage
      ? 'scan-launch-help'
      : errorMessage
        ? 'scan-launch-error'
        : launchHelp || recoveredMessage
          ? 'scan-launch-help'
          : errors.checks
            ? 'scan-checks-error'
            : undefined;

  const hasImage = Boolean(imageReference);
  const hasChecks = canonicalSelected.length > 0;
  const selectedChecks = canonicalSelected.map((check) => scanCheckLabels[check]).join(', ');
  const readiness: Readiness =
    submissionPhase === 'launching'
      ? 'launching'
      : pendingMessage
        ? 'checking'
        : showWait && launchWaiting
          ? 'waiting'
          : errors.checks || errors.imageReference
            ? 'error'
            : creationError && !eligibilityMessage
              ? 'refused'
              : needsRecheck
                ? 'unavailable'
                : errorMessage
                  ? 'error'
                  : demo
                    ? 'demo'
                    : !live
                      ? 'auth'
                      : !hasImage || !hasChecks
                        ? 'empty'
                        : actionBlocked
                          ? 'checking'
                          : restoredAttempt && preflightStatus === null
                            ? 'unchecked'
                            : 'ready';

  return (
    <section
      className="workbench-v2__section workbench-v2__confirmation scan-confirm"
      aria-labelledby="confirmation-title"
      onClickCapture={guard}
    >
      <header className="scan-confirm__header">
        <h2 id="confirmation-title" ref={confirmationTitle} tabIndex={-1} className="scan-confirm__title">
          <span className="workbench-v2__step">3</span> Подтверждение
        </h2>
        {!unsupported ? (
          <span className="scan-confirm__badge" data-state={readiness}>
            {readinessLabels[readiness]}
          </span>
        ) : null}
      </header>

      <dl id="scan-launch-selection" className="scan-confirm__summary">
        <div className="scan-confirm__field" data-empty={!hasImage || undefined}>
          <dt>Выбранный образ</dt>
          <dd
            className={hasImage ? 'workbench-v2__reference scan-confirm__reference' : 'scan-confirm__empty'}
          >
            {imageReference || 'Выберите образ на шаге 1.'}
          </dd>
        </div>
        <div
          className="scan-confirm__field"
          data-empty={!hasChecks || undefined}
          data-error={errors.checks ? '' : undefined}
        >
          <dt>Выбранные проверки</dt>
          <dd>
            {hasChecks ? (
              selectedChecks
            ) : (
              <span className="scan-confirm__empty">
                {errors.checks ? 'Не выбраны' : 'Выберите хотя бы одну проверку на шаге 2.'}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {errorMessage ? (
        <span hidden id="scan-launch-error">
          {eligibilityMessage && needsRecheck ? `${errorMessage} ${noLaunch}` : errorMessage}
        </span>
      ) : null}

      {!demo && live && eligibilityAccessError === null && !needsRecheck && !showWait && !creationError ? (
        <ActiveScanHint
          image={imageReference}
          checks={canonicalSelected}
          eligibility={localEligibility}
          busy={busy}
        />
      ) : null}

      <InlineStatus id="scan-launch-help" className={pendingMessage ? 'sr-only' : undefined}>
        {pendingMessage || (showWait && launchWaiting ? null : recoveredMessage || launchHelp)}
      </InlineStatus>

      {!demo ? (
        <p
          id="scan-launch-wait"
          className={showWait ? 'scan-create-page__wait scan-confirm__wait' : 'sr-only'}
        >
          <span
            role="status"
            aria-label={
              showWait
                ? launchWaiting || waitIsAdmission
                  ? 'Ожидание сервера'
                  : 'Пауза завершена'
                : undefined
            }
            aria-atomic="true"
          >
            <span id="scan-launch-wait-reason">
              {showWait && launchWaiting
                ? `${waitLabel}${waitIsAdmission ? '' : ` ${noLaunch}`}${wait.localPause ? ' Сервер не указал срок.' : ''}`
                : null}
              {showWait && !launchWaiting
                ? `${waitIsAdmission ? waitLabel : 'Пауза завершена.'} Можно повторить вручную.`
                : null}
            </span>
          </span>
          {showWait && launchWaiting ? (
            <span id="scan-launch-wait-countdown">
              {wait.localPause
                ? ' Пауза перед ручной попыткой: '
                : waitIsAdmission
                  ? ' Повтор через '
                  : ' Повтор доступен через '}
              {waitSeconds} с.
            </span>
          ) : null}
        </p>
      ) : null}

      {previousReport ? (
        <WorkbenchLink to={`/scans/${encodeURIComponent(previousReport)}`}>Открыть отчёт</WorkbenchLink>
      ) : null}
      <button
        className="workbench-v2__primary scan-confirm__launch"
        data-click-key={needsRecheck ? 'recheck' : previousReport ? 'new' : 'launch'}
        type="button"
        disabled={actionBlocked && !submitFocused}
        aria-disabled={(actionBlocked && submitFocused) || undefined}
        aria-busy={checkingAvailability || submissionPhase === 'launching' || undefined}
        onFocus={() => setSubmitFocused(true)}
        onBlur={() => setSubmitFocused(false)}
        onClick={() => {
          if (!actionBlocked) {
            onPrimaryAction();
          }
        }}
        aria-describedby={launchDescription}
      >
        <span className="scan-confirm__launch-label">
          {checkingAvailability || submissionPhase === 'launching' ? (
            <LoaderCircle
              className="scan-create-page__spinner motion-safe:animate-spin"
              size={17}
              aria-hidden="true"
            />
          ) : (
            <ShieldCheck size={18} aria-hidden="true" />
          )}
          <span>
            {demo || !live
              ? 'Запуск недоступен'
              : needsRecheck && localEligibility?.reason === 'UNSUPPORTED_SCAN'
                ? 'Измените образ или набор проверок'
                : checkingAvailability
                  ? 'Проверка доступности…'
                  : submissionPhase === 'launching'
                    ? 'Запустить проверку'
                    : needsRecheck
                      ? 'Повторить проверку доступности'
                      : previousReport
                        ? 'Запустить заново'
                        : 'Запустить проверку'}
          </span>
        </span>
      </button>

      <footer className="scan-confirm__footer">
        {demo ? (
          <WorkbenchLink className="scan-confirm__link" to="/scans/new">
            Открыть форму в аккаунте
          </WorkbenchLink>
        ) : null}
        <ScanInfoDialog
          presentation="sheet"
          title="Ограничения проверки"
          description="Проверяем публичные образы Docker Hub для Linux (amd64)."
        >
          <p>Результаты поиска могут быть неточными, а отчёт — неполным.</p>
          <AgreementLink hash="scans" label="Условия проверок" onNavigate={rememberFormReturn} />
        </ScanInfoDialog>
        <WorkbenchLink
          className="scan-confirm__link"
          to="/demo/scans/partial-demo"
          onClick={(event) => {
            if (isSameTabLinkClick(event)) {
              rememberFormReturn();
            }
          }}
        >
          Посмотреть пример отчёта
        </WorkbenchLink>
      </footer>
    </section>
  );
}
