import { useState, type RefObject } from 'react';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';

import { ActiveScanHint } from '../ActiveScanHint/ActiveScanHint';
import type { ScanCreateViewProps } from '../../model/viewTypes';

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
  const launchDescription = showWait ? 'scan-launch-wait'
    : pendingMessage || launchHelp ? 'scan-launch-help' : errors.checks ? 'scan-checks-error' : undefined;

  return (
    <section className="workbench-v2__section workbench-v2__confirmation" aria-labelledby="confirmation-title">
      <h2 id="confirmation-title" ref={confirmationTitle} tabIndex={-1}>
        <span className="workbench-v2__step">3</span> Подтверждение
      </h2>
      <dl id="scan-launch-selection" className="scan-create-page__selection">
        <div><dt>Выбранный образ</dt><dd className="workbench-v2__reference">{imageReference || 'Пока не выбран'}</dd></div>
        <div><dt>Выбранные проверки</dt><dd>{canonicalSelected.map(check => scanCheckLabels[check]).join(', ') || 'Пока не выбраны'}</dd></div>
      </dl>
      {!demo && live && eligibilityAccessError === null ? (
        <ActiveScanHint image={imageReference} checks={canonicalSelected} eligibility={localEligibility} busy={busy} />
      ) : null}
      <label className="workbench-v2__consent">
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
      <p id="scan-launch-wait" className={showWait ? 'scan-create-page__wait' : 'sr-only'}>
        <span role="status" aria-label="Ожидание сервера" aria-atomic="true">
          {showWait ? `${waitLabel}${launchWaiting ? '' : ' Можно повторить.'}` : ''}
        </span>
        {showWait && launchWaiting ? <span> Повтор через {Math.max(1, waitSeconds)} с.</span> : null}
      </p>
      <button
        className="workbench-v2__primary"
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
      <WorkbenchLink to="/demo/scans/partial-demo">
        Посмотреть пример отчёта
      </WorkbenchLink>
    </section>
  );
}
