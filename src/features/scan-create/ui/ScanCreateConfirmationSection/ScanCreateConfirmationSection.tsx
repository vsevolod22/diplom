import { useState, type RefObject } from 'react';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';

import { ActiveScanHint } from '../ActiveScanHint/ActiveScanHint';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import { failureDetailMessage } from '../../scanCreateSchema';

type ScanCreateConfirmationSectionProps = Pick<
  ScanCreateViewProps,
  | 'demo' | 'live' | 'busy' | 'restoredAttempt' | 'imageReference' | 'errors' | 'canonicalSelected' | 'checks'
  | 'eligibilityAccessError' | 'eligibilityBusy' | 'eligibilityPending' | 'submissionPhase' | 'admissionWaiting'
  | 'eligibilityWaiting' | 'recoveryEligible' | 'selectionEligible' | 'localEligibility' | 'eligibilityError'
  | 'confirmed' | 'wait' | 'waitLabel' | 'waitSeconds' | 'samePendingAttempt' | 'error'
  | 'onConsentChange' | 'onRefreshEligibility'
> & {
  confirmationTitle: RefObject<HTMLHeadingElement | null>;
  waitAtSubmit: ScanWait | null;
  launchWaiting: boolean;
  submitBlocked: boolean;
};

export function ScanCreateConfirmationSection({
  demo, live, busy, restoredAttempt, imageReference, errors, canonicalSelected, checks,
  eligibilityAccessError, eligibilityBusy, eligibilityPending, submissionPhase, admissionWaiting,
  eligibilityWaiting, recoveryEligible, selectionEligible, localEligibility, eligibilityError,
  confirmed, wait, waitLabel, waitSeconds, samePendingAttempt, error, onConsentChange,
  onRefreshEligibility, confirmationTitle, waitAtSubmit, launchWaiting, submitBlocked,
}: ScanCreateConfirmationSectionProps) {
  // Keep a focused action in place when a response or cooldown blocks it.
  const [refreshFocused, setRefreshFocused] = useState(false);
  const [submitFocused, setSubmitFocused] = useState(false);
  const waiting = admissionWaiting || eligibilityWaiting;
  const refreshBlocked = busy || waiting || eligibilityAccessError === 401;
  const pendingMessage = submissionPhase === 'rechecking' ? 'Повторно проверяем допуск перед запуском…'
    : submissionPhase === 'launching' ? 'Ждём подтверждения запроса на запуск…'
    : eligibilityPending && !waiting ? 'Проверяем доступность запуска для выбранного образа…' : '';
  const launchIssue = error || eligibilityError || (eligibilityAccessError === 401 ? 'Сессия недействительна. Войдите заново.'
    : eligibilityAccessError === 403 ? 'Аккаунту не выдан доступ к сканированию.' : '');
  const admissionResult = wait?.reason === 'admission' && wait !== waitAtSubmit;
  const waitingToRetry = launchWaiting || (eligibilityWaiting && !recoveryEligible);
  const showWait = !demo && live && !pendingMessage && wait !== null && eligibilityAccessError === null &&
    (waitingToRetry || admissionResult || (!samePendingAttempt && !launchIssue && !selectionEligible));
  const showIssue = !demo && live && !pendingMessage && !showWait && !!launchIssue;
  const showRecoveryLink = !recoveryEligible && !pendingMessage && !(showIssue && error);
  const waitPrefix = admissionResult
    ? admissionWaiting ? 'Сервер пока не принимает новый запуск. Скан не создан;' : 'Скан не создан;'
    : `${waitLabel}:`;
  const targetUnavailable = localEligibility?.imageReference === imageReference && !localEligibility.eligible;
  const launchHelp = demo ? 'Демо: запуск реальной проверки отключён.' : !live ? 'Для запуска войдите в аккаунт.'
    : !recoveryEligible ? 'Предыдущий запуск не подтверждён. Проверьте список, затем нажмите «Проверить доступность снова» и заново подтвердите цель. Повтор использует прежний запрос; автоматического запуска нет.'
    : !imageReference ? 'Сначала выберите образ.'
    : !checks.length ? (errors.checks ? '' : 'Выберите хотя бы одну проверку.')
    : !samePendingAttempt && !selectionEligible ? targetUnavailable && !eligibilityBusy
      ? localEligibility.failureDetail ? failureDetailMessage(localEligibility.failureDetail)
        : `Запуск недоступен: ${{ READY: 'допуск ещё не подтверждён', UNSUPPORTED_SCAN: 'образ или набор проверок не поддерживается', SCANNER_UNAVAILABLE: 'сканер недоступен', DB_UNAVAILABLE: 'база уязвимостей недоступна' }[localEligibility.reason]}.`
      : 'Доступность выбранных проверок пока не подтверждена.'
    : samePendingAttempt ? !confirmed ? 'Подтвердите выбор, чтобы вручную повторить прежний запрос.'
      : restoredAttempt ? 'Можно повторить прежний запрос вручную. Перед повтором проверим допуск.' : 'Можно вручную повторить прежний запрос.'
    : confirmed ? 'Можно запускать проверку.' : 'Выбранные проверки доступны. Перед запуском проверим ещё раз.';
  const launchDescription = showWait ? 'scan-launch-wait' : showIssue ? 'scan-launch-error'
    : pendingMessage || launchHelp ? 'scan-launch-help' : 'scan-checks-error';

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
        <span>Подтверждаю выбранную цель и область. Отметка не запускает проверку.</span>
      </label>
      <InlineStatus id="scan-launch-help" data-pending={pendingMessage ? '' : undefined}>
        {pendingMessage ? <>
          <span className="scan-create-page__spinner motion-safe:animate-spin" aria-hidden="true"><LoaderCircle size={16} /></span>
          <span>{pendingMessage}</span>
        </> : showWait || showIssue ? null : launchHelp}
      </InlineStatus>
      <InlineStatus id="scan-launch-wait" className="sr-only" aria-live="polite" aria-label="Ожидание сервера">
        {showWait ? `${waitLabel}: ${admissionResult ? 'скан не создан; ' : ''}${waitingToRetry ? 'повтор пока недоступен; дождитесь окончания ожидания.' : 'можно повторить вручную.'} Это не гарантия доступности; автоматического запуска нет.` : ''}
      </InlineStatus>
      {showWait ? <p className="scan-create-page__wait">
        {waitPrefix}
        {waitingToRetry ? ` повтор не раньше чем через ${Math.max(1, waitSeconds)} с.` : ' можно повторить вручную.'} Это не гарантия доступности; автоматического запуска нет.
      </p> : null}
      {showIssue ? <div className="scan-create-page__error" role="alert">
        <p id="scan-launch-error">{launchIssue}</p>
        {error ? <Link to="/scans">Проверить список перед повтором</Link> : null}
      </div> : null}
      {eligibilityAccessError === 401 ? <WorkbenchLink to="/login" state={{ returnTo: '/scans/new' }}>Войдите заново</WorkbenchLink> : null}
      {showRecoveryLink ? (
        <WorkbenchLink to="/scans">Проверить список перед повтором</WorkbenchLink>
      ) : null}
      {!demo && live ? (
        <GuardedButton
          variant="secondary"
          className="scan-create-page__refresh max-w-full justify-self-start text-sm"
          disabled={refreshBlocked && !refreshFocused}
          aria-disabled={eligibilityBusy || (refreshBlocked && refreshFocused) || undefined}
          onFocus={() => setRefreshFocused(true)}
          onBlur={() => setRefreshFocused(false)}
          onClick={() => {
            if (!refreshBlocked && !eligibilityBusy) onRefreshEligibility();
          }}
        >
          Проверить доступность снова
        </GuardedButton>
      ) : null}
      <button
        className="workbench-v2__primary"
        type="submit"
        disabled={submitBlocked && !submitFocused}
        aria-disabled={(submitBlocked && submitFocused) || undefined}
        onFocus={() => setSubmitFocused(true)}
        onBlur={() => setSubmitFocused(false)}
        onClick={event => { if (submitBlocked) event.preventDefault(); }}
        title={demo ? 'Демо не запускает реальные сканы' : undefined}
        aria-describedby={launchDescription}
      >
        {demo || !live ? 'Запуск недоступен' : 'Запустить проверку'}
        <ShieldCheck size={18} aria-hidden="true" />
      </button>
      <p className="workbench-v2__help">Пустой результат не гарантирует безопасность. Непроверенные области будут отмечены в отчёте.</p>
      <ScanInfoDialog presentation="sheet" title="Ограничения проверки" description="Почему проверка может не запуститься или дать частичный результат.">
        <section>
          <h3>Поддерживаемые образы</h3>
          <p>Проверяем образы Linux amd64 из публичного Docker Hub. Точная сборка появится в отчёте после подтверждения сервером.</p>
        </section>
        <section>
          <h3>Размер и время</h3>
          <p>Ограничены размер образа и файлов, число слоёв, время обработки и место на диске. Если сервер сообщает о превышении, выберите меньшую сборку.</p>
        </section>
        <section>
          <h3>Границы результата</h3>
          <p>Проверяем образ, не работающий контейнер и не сервер. Список пакетов не заменяет проверку уязвимостей: для неё нужна доступная база. Проверка настроек читает пользователя запуска, но не исследует Dockerfile, права работающего контейнера или сервер.</p>
        </section>
        <section>
          <h3>Объяснение ИИ</h3>
          <p>Включается отдельно в отчёте. Перед передачей данных внешнему провайдеру запросим согласие.</p>
        </section>
      </ScanInfoDialog>
      <WorkbenchLink to="/demo/scans/partial-demo">
        {demo ? 'Посмотреть пример отчёта' : 'Посмотреть пример отчёта без запуска'}
      </WorkbenchLink>
    </section>
  );
}
