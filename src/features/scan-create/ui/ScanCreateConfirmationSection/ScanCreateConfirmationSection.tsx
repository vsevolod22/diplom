import { useState, type RefObject } from 'react';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';

import { ActiveScanHint } from '../ActiveScanHint/ActiveScanHint';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import './ScanCreateConfirmationSection.css';

type ScanCreateConfirmationSectionProps = Pick<
  ScanCreateViewProps,
  | 'demo' | 'live' | 'busy' | 'imageReference' | 'errors' | 'canonicalSelected'
  | 'eligibilityAccessError' | 'eligibilityPending' | 'submissionPhase'
  | 'localEligibility' | 'eligibilityError' | 'confirmed' | 'wait' | 'waitLabel' | 'waitSeconds'
  | 'onConsentChange' | 'onLaunch'
> & {
  confirmationTitle: RefObject<HTMLHeadingElement | null>;
  launchWaiting: boolean;
  submitBlocked: boolean;
};

type Readiness = 'pending' | 'error' | 'demo' | 'auth' | 'empty' | 'consent' | 'ready';

const readinessLabels: Record<Readiness, string> = {
  pending: 'Ожидание',
  error: 'Нужно исправить',
  demo: 'Демо',
  auth: 'Нужен вход',
  empty: 'Не заполнено',
  consent: 'Нужно согласие',
  ready: 'Готово',
};

export function ScanCreateConfirmationSection({
  demo, live, busy, imageReference, errors, canonicalSelected,
  eligibilityAccessError, eligibilityPending, submissionPhase,
  localEligibility, eligibilityError, confirmed, wait, waitLabel, waitSeconds,
  onConsentChange, onLaunch, confirmationTitle, launchWaiting, submitBlocked,
}: ScanCreateConfirmationSectionProps) {
  // Keep a focused action in place when a response or cooldown blocks it.
  const [submitFocused, setSubmitFocused] = useState(false);
  const pendingMessage = submissionPhase === 'launching' ? 'Ждём подтверждения запуска…'
    : submissionPhase === 'rechecking' || (eligibilityPending && !launchWaiting) ? 'Проверяем доступность…' : '';
  const showWait = !demo && live && !pendingMessage && wait !== null && eligibilityAccessError !== 401;
  useErrorToast(!demo && live && !pendingMessage && !showWait ? eligibilityError : null);
  const launchHelp = !demo && !live ? 'Для запуска войдите в аккаунт.' : '';
  const accessError = eligibilityAccessError === 401
    ? 'Сессия истекла. Войдите снова, чтобы запустить проверку.'
    : eligibilityAccessError === 403 ? 'Нет доступа к сканированию.' : '';
  const eligibilityMessage = !demo && live && !pendingMessage && !showWait ? accessError || eligibilityError : '';
  const checksMessage = errors.checks ? 'Нужна хотя бы одна проверка — вернитесь к шагу 2.' : '';
  const errorMessage = !pendingMessage && !showWait ? eligibilityMessage || checksMessage : '';
  const launchDescription = showWait ? 'scan-launch-wait'
    : pendingMessage ? 'scan-launch-help'
    : errorMessage ? 'scan-launch-error'
    : launchHelp ? 'scan-launch-help'
    : errors.checks ? 'scan-checks-error' : undefined;

  const hasImage = Boolean(imageReference);
  const hasChecks = canonicalSelected.length > 0;
  const selectedChecks = canonicalSelected.map(check => scanCheckLabels[check]).join(', ');
  const readiness: Readiness = pendingMessage ? 'pending'
    : errorMessage || errors.checks || errors.imageReference ? 'error'
    : demo ? 'demo'
    : !live ? 'auth'
    : !hasImage || !hasChecks ? 'empty'
    : !confirmed ? 'consent'
    : submitBlocked ? 'pending'
    : 'ready';

  return (
    <section className="workbench-v2__section workbench-v2__confirmation scan-confirm" aria-labelledby="confirmation-title">
      <header className="scan-confirm__header">
        <h2 id="confirmation-title" ref={confirmationTitle} tabIndex={-1} className="scan-confirm__title">
          <span className="workbench-v2__step">3</span> Подтверждение
        </h2>
        <span className="scan-confirm__badge" data-state={readiness}>{readinessLabels[readiness]}</span>
      </header>

      <dl id="scan-launch-selection" className="scan-confirm__summary">
        <div className="scan-confirm__field" data-empty={!hasImage || undefined}>
          <dt>Выбранный образ</dt>
          <dd className={hasImage ? 'workbench-v2__reference scan-confirm__reference' : 'scan-confirm__empty'}>
            {imageReference || 'Выберите образ на шаге 1.'}
          </dd>
        </div>
        <div className="scan-confirm__field" data-empty={!hasChecks || undefined} data-error={errors.checks ? '' : undefined}>
          <dt>Выбранные проверки</dt>
          <dd>
            {hasChecks ? selectedChecks : (
              <span className="scan-confirm__empty">Выберите хотя бы одну проверку на шаге 2.</span>
            )}
          </dd>
        </div>
      </dl>

      {errorMessage ? (
        <p id="scan-launch-error" className="scan-confirm__error">
          <strong>Ошибка.</strong> {errorMessage}
        </p>
      ) : null}

      {!demo && live && eligibilityAccessError === null ? (
        <ActiveScanHint image={imageReference} checks={canonicalSelected} eligibility={localEligibility} busy={busy} />
      ) : null}

      <label className="workbench-v2__consent scan-confirm__consent">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={busy}
          aria-describedby="scan-launch-selection"
          onChange={onConsentChange}
        />
        <span>Подтверждаю выбранный образ и проверки</span>
      </label>

      <InlineStatus id="scan-launch-help" data-pending={pendingMessage ? '' : undefined}>
        {pendingMessage ? <>
          <span className="scan-create-page__spinner motion-safe:animate-spin" aria-hidden="true"><LoaderCircle size={16} /></span>
          <span>{pendingMessage}</span>
        </> : showWait ? null : launchHelp}
      </InlineStatus>

      <p id="scan-launch-wait" className={showWait ? 'scan-create-page__wait scan-confirm__wait' : 'sr-only'}>
        <span role="status" aria-label="Ожидание сервера" aria-atomic="true">
          {showWait ? `${waitLabel}${launchWaiting ? '' : ' Можно повторить.'}` : ''}
        </span>
        {showWait && launchWaiting ? <span> Повтор через {Math.max(1, waitSeconds)} с.</span> : null}
      </p>

      <button
        className="workbench-v2__primary scan-confirm__launch"
        type="button"
        disabled={submitBlocked && !submitFocused}
        aria-disabled={(submitBlocked && submitFocused) || undefined}
        onFocus={() => setSubmitFocused(true)}
        onBlur={() => setSubmitFocused(false)}
        onClick={() => { if (!submitBlocked) onLaunch(); }}
        aria-describedby={launchDescription}
      >
        {demo || !live ? 'Запуск недоступен' : 'Запустить проверку'}
        <ShieldCheck size={18} aria-hidden="true" />
      </button>

      <footer className="scan-confirm__footer">
        <ScanInfoDialog presentation="sheet" title="Ограничения проверки" description="Проверяем публичные образы Docker Hub для Linux (amd64).">
          <section>
            <h3>Размер и время</h3>
            <p>Действуют лимиты на размер образа, число слоёв и время обработки.</p>
          </section>
          <section>
            <h3>Границы результата</h3>
            <p>Проверяем файлы и метаданные образа. Работающий контейнер и сервер вне проверки.</p>
          </section>
          <section>
            <h3>Объяснение ИИ</h3>
            <p>Включается отдельно в отчёте. Перед передачей данных внешнему провайдеру запросим согласие.</p>
          </section>
        </ScanInfoDialog>
        <WorkbenchLink className="scan-confirm__link" to="/demo/scans/partial-demo">
          Посмотреть пример отчёта
        </WorkbenchLink>
      </footer>
    </section>
  );
}
