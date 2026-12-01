import { useRef, useState, type ChangeEventHandler, type FormEventHandler, type KeyboardEventHandler } from 'react';
import type { FieldErrors, UseFormRegisterReturn } from 'react-hook-form';
import { ArrowLeft, ArrowRight, Check, ChevronRight, LoaderCircle, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ScanShell } from '@/features/scans/ScanShell';

import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { ScanInfoDialog } from '@/shared/ui/ScanInfoDialog';
import { Button } from '@/shared/ui/scan-primitives';

import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { OLDER_IMAGE_PRESETS } from '@/pages/scans/imageSelection';
import { ActiveScanHint } from './ActiveScanHint';
import { focusScanCreateStep } from './focusScanCreateStep';
import { ScanImageDiscovery, type ScanImageDiscoveryProps } from './ScanImageDiscovery';
import { failureDetailMessage, pinnedExample, type FormValues, type ImageEligibility } from './scanCreateSchema';

export type ScanCreateViewProps = ScanImageDiscoveryProps & {
  live: boolean;
  restoredAttempt: boolean;
  errors: FieldErrors<FormValues>;
  manualReference: UseFormRegisterReturn<'imageReference'>;
  checkRegistrations: Record<FormValues['checks'][number], UseFormRegisterReturn<'checks'>> | null;
  localSelected: boolean;
  localCheckSets: ImageEligibility['allowedCheckSets'];
  canonicalSelected: FormValues['checks'];
  checks: FormValues['checks'];
  eligibilityAccessError: 401 | 403 | null;
  eligibilityBusy: boolean;
  eligibilityPending: boolean;
  submissionPhase: 'rechecking' | 'launching' | null;
  admissionWaiting: boolean;
  eligibilityWaiting: boolean;
  recoveryEligible: boolean;
  selectionEligible: boolean | undefined;
  localEligibility: ImageEligibility | null;
  eligibilityError: string;
  confirmed: boolean;
  wait: ScanWait | null;
  waitLabel: string;
  waitSeconds: number;
  samePendingAttempt: boolean;
  error: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  normalizeManualReference: (showError: boolean) => void;
  onManualKeyDown: KeyboardEventHandler<HTMLInputElement>;
  onCheckSetChange: (checks: FormValues['checks']) => void;
  onConsentChange: ChangeEventHandler<HTMLInputElement>;
  onRefreshEligibility: () => void;
};

export function ScanCreateView({
  demo, live, busy, restoredAttempt, imageReference, errors, manualReference, checkRegistrations,
  localSelected, localCheckSets, canonicalSelected, checks, eligibilityAccessError, eligibilityBusy,
  eligibilityPending, submissionPhase, admissionWaiting, eligibilityWaiting, recoveryEligible, selectionEligible, localEligibility,
  eligibilityError, confirmed, wait, waitLabel, waitSeconds, samePendingAttempt, error, onSubmit,
  selectTarget, normalizeManualReference, onManualKeyDown, onCheckSetChange, onConsentChange,
  onRefreshEligibility, ...discovery
}: ScanCreateViewProps) {
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  // Keep a focused action in place when a response or cooldown blocks it.
  const [refreshFocused, setRefreshFocused] = useState(false);
  const [submitFocused, setSubmitFocused] = useState(false);
  // A new attempt replaces the outcome associated with an expired cooldown.
  const [waitAtSubmit, setWaitAtSubmit] = useState<ScanWait | null>(null);
  const waiting = admissionWaiting || eligibilityWaiting;
  const launchWaiting = admissionWaiting || (eligibilityWaiting && !samePendingAttempt);
  const refreshBlocked = busy || waiting || eligibilityAccessError === 401;
  const submitBlocked = demo || !live || !confirmed || !checks.length || busy || eligibilityAccessError !== null || !recoveryEligible ||
    launchWaiting || (!samePendingAttempt && !selectionEligible);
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
    <ScanShell demo={demo} compact>
      <section className="workbench-v2 workbench-v2--create scan-create-page" aria-labelledby="new-scan">
        <header className="workbench-v2__heading">
          <div>
            <h1 id="new-scan">Новая проверка</h1>
            <p>Выберите публичный образ Docker Hub и нужные проверки.</p>
          </div>
        </header>

        <div className="workbench-v2__create-layout">
          <form className="workbench-v2__form" aria-label="Параметры скана" onSubmit={event => {
            if (!submitBlocked) setWaitAtSubmit(wait);
            onSubmit(event);
          }}>
            <section className="workbench-v2__section workbench-v2__image scan-image-selection" aria-labelledby="image-section-title">
              <h2 id="image-section-title"><span className="workbench-v2__step">1</span> Образ</h2>
              <ScanImageDiscovery key={discovery.repository} {...discovery} demo={demo} busy={busy}
                imageReference={imageReference} selectTarget={selectTarget} />
              <details className="scan-image-selection__examples">
                <summary>Тестовые образы</summary>
              <fieldset className="scan-image-selection__presets" disabled={busy}>
                <legend>Устаревшие версии — только для тестирования, не для рабочих приложений</legend>
                <p>Первый пример — устаревшая сборка Node.js сентября 2023 года для изучения уязвимостей. Число находок определяется проверкой.</p>
                <div className="scan-a1__targets">
                  {OLDER_IMAGE_PRESETS.map(target => <button key={target.reference} type="button" className="scan-a1__target"
                    aria-pressed={imageReference === target.reference} onClick={() => selectTarget({ ...target, scannable: false })}>
                    <strong>{target.label}</strong><span>Выбрать и проверить доступность</span>
                    {imageReference === target.reference ? <Check size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
                  </button>)}
                </div>
              </fieldset>
              </details>
              <details className="scan-image-selection__manual">
                <summary>Указать адрес вручную</summary>
                <label htmlFor="image-reference">Адрес образа в Docker Hub</label>
                <input id="image-reference" disabled={busy} {...manualReference} autoComplete="off" spellCheck={false}
                  onKeyDown={onManualKeyDown}
                  aria-invalid={!!errors.imageReference} aria-describedby="image-reference-help image-reference-error" />
                <p id="image-reference-error" role={errors.imageReference ? 'alert' : undefined}>
                  {errors.imageReference?.type === 'manual' ? errors.imageReference.message
                    : errors.imageReference ? 'Укажите публичный образ Docker Hub с версией, например nginx:1.24. Ссылки на сайты и другие реестры не подходят.' : null}
                </p>
                <p id="image-reference-help">Например: nginx:1.24 или owner/name:Tag. Дополним адрес и сохраним регистр тега. Не вводите пароли, токены или ссылки на сайты.</p>
                <button type="button" disabled={busy} onClick={() => normalizeManualReference(true)}>Использовать адрес</button>
                <details>
                  <summary>Полный адрес и точная сборка</summary>
                  <p>Также принимаются docker.io/… и registry-1.docker.io/… с явным тегом или @sha256:… для точной сборки. Другие реестры не поддерживаются.</p>
                </details>
                <details><summary>Сохранённый пример для прежнего профиля</summary>
                  <button type="button" disabled={busy} onClick={() => selectTarget(pinnedExample)}>Выбрать закреплённый nginx</button>
                  <p>Совместимость с прежним профилем тоже требует актуального допуска сервера.</p>
                </details>
              </details>
            </section>
            <fieldset id="scan-checks" className="workbench-v2__section workbench-v2__checks" disabled={busy} aria-invalid={!!errors.checks}
              aria-describedby={errors.checks ? 'scan-checks-error' : undefined}
              aria-errormessage={errors.checks ? 'scan-checks-error' : undefined}>
              <legend><span className="workbench-v2__step">2</span> Проверки</legend>
              {localSelected ? <div role="group" aria-label="Доказанные наборы локального профиля">
                {localCheckSets.map(set => <label key={set.join(',')}><input type="radio" name="local-check-set"
                  checked={JSON.stringify(canonicalSelected) === JSON.stringify(set)} onChange={() => onCheckSetChange(set)} />
                  <span>{set.map(check => scanCheckLabels[check]).join(' + ')}</span></label>)}
                <p>Для этого образа доступны только показанные наборы проверок. Проверка настроек образа недоступна.</p>
              </div> : <div className="workbench-v2__check-options">
              <label>
                <input type="checkbox" value="secret" {...checkRegistrations!.secret} />
                <span><strong>Возможные секреты</strong><small>Поиск ключей и паролей</small></span>
              </label>
              <label>
                <input type="checkbox" value="sbom" {...checkRegistrations!.sbom} />
                <span><strong>Состав образа</strong><small>Список пакетов и версий</small></span>
              </label>
              <label>
                <input type="checkbox" value="vuln" {...checkRegistrations!.vuln} />
                <span><strong>Уязвимости</strong><small>Сравнение пакетов с базой известных проблем</small></span>
              </label>
              <label>
                <input type="checkbox" value="config" {...checkRegistrations!.config} />
                <span><strong>Настройки</strong><small>От какого пользователя запускается образ</small></span>
              </label>
              </div>}

              {errors.checks ? <p id="scan-checks-error" role="alert">{errors.checks.message}</p> : null}
              <button type="button" className="scan-create-page__next"
                onClick={() => focusScanCreateStep(confirmationTitle.current, 'start')}>
                К подтверждению <ArrowRight size={16} aria-hidden="true" />
              </button>
            </fieldset>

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
            <p id="scan-launch-help" role="status" aria-atomic="true" data-pending={pendingMessage ? '' : undefined}>
              {pendingMessage ? <>
                <span className="scan-create-page__spinner motion-safe:animate-spin" aria-hidden="true"><LoaderCircle size={16} /></span>
                <span>{pendingMessage}</span>
              </> : showWait || showIssue ? null : launchHelp}
            </p>
            <p id="scan-launch-wait" className="sr-only" role="status" aria-live="polite" aria-atomic="true" aria-label="Ожидание сервера">
              {showWait ? `${waitLabel}: ${admissionResult ? 'скан не создан; ' : ''}${waitingToRetry ? 'повтор пока недоступен; дождитесь окончания ожидания.' : 'можно повторить вручную.'} Это не гарантия доступности; автоматического запуска нет.` : ''}
            </p>
            {showWait ? <p className="scan-create-page__wait">
              {waitPrefix}
              {waitingToRetry ? ` повтор не раньше чем через ${Math.max(1, waitSeconds)} с.` : ' можно повторить вручную.'} Это не гарантия доступности; автоматического запуска нет.
            </p> : null}
            {showIssue ? <div className="scan-create-page__error" role="alert">
              <p id="scan-launch-error">{launchIssue}</p>
              {error ? <Link to="/scans">Проверить список перед повтором</Link> : null}
            </div> : null}
            {eligibilityAccessError === 401 ? <Link className="workbench-v2__text-link" to="/login" state={{ returnTo: '/scans/new' }}>Войдите заново</Link> : null}
            {showRecoveryLink ? (
              <Link className="workbench-v2__text-link" to="/scans">Проверить список перед повтором</Link>
            ) : null}
            {!demo && live ? (
              <Button
                type="button"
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
              </Button>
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
            <Link className="workbench-v2__text-link" to="/demo/scans/partial-demo">
              {demo ? 'Посмотреть пример отчёта' : 'Посмотреть пример отчёта без запуска'}
            </Link>
            </section>
          </form>

        </div>
        <Link className="workbench-v2__text-link" to={demo ? '/demo/scans' : '/scans'}>
          <ArrowLeft size={16} aria-hidden="true" /> К списку
        </Link>
      </section>
    </ScanShell>
  );
}
