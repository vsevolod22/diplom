import { useRef, type ChangeEventHandler, type FormEventHandler, type KeyboardEventHandler } from 'react';
import type { FieldErrors, UseFormRegisterReturn } from 'react-hook-form';
import { ArrowLeft, ArrowRight, Box, Check, ChevronRight, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ScanShell } from '@/features/scans/ScanShell';

import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { ScanInfoDialog } from '@/shared/ui/ScanInfoDialog';
import { Button } from '@/shared/ui/scan-primitives';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import { OLDER_IMAGE_PRESETS } from '@/pages/scans/imageSelection';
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
  admissionWaiting, eligibilityWaiting, recoveryEligible, selectionEligible, localEligibility,
  eligibilityError, confirmed, wait, waitLabel, waitSeconds, samePendingAttempt, error, onSubmit,
  selectTarget, normalizeManualReference, onManualKeyDown, onCheckSetChange, onConsentChange,
  onRefreshEligibility, ...discovery
}: ScanCreateViewProps) {
  const confirmationTitle = useRef<HTMLHeadingElement>(null);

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
          <form className="workbench-v2__form" aria-label="Параметры скана" aria-busy={busy} onSubmit={onSubmit}>
            {restoredAttempt ? <p className="workbench-v2__recovery" role="status">Предыдущий запуск не подтверждён. Сначала <Link to="/scans">проверьте список</Link>. Если нужен повтор, нажмите «Проверить доступность снова» и заново подтвердите цель. Повтор использует прежний запрос; автоматического запуска нет.</p> : null}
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
              <p className="workbench-v2__help">Проверяем сам образ, не работающий контейнер и не сервер. Список пакетов не заменяет проверку уязвимостей.</p>
              {errors.checks ? <p id="scan-checks-error" role="alert">{errors.checks.message}</p> : null}
              <button type="button" className="scan-create-page__next"
                onClick={() => focusScanCreateStep(confirmationTitle.current, 'start')}>
                К подтверждению <ArrowRight size={16} aria-hidden="true" />
              </button>
            </fieldset>
            <aside className="workbench-v2__selection-summary" aria-labelledby="selected-target-title">
              <h2 id="selected-target-title"><Box size={19} aria-hidden="true" /> Перед запуском</h2>
              <dl>
                <div><dt>Выбранный образ</dt><dd className="workbench-v2__reference">{imageReference || 'Пока не выбран'}</dd></div>
                <div><dt>Выбранные проверки</dt><dd>{canonicalSelected.length ? <ul>{canonicalSelected.map(check => <li key={check}><Check size={14} aria-hidden="true" />{scanCheckLabels[check]}</li>)}</ul> : 'Пока не выбраны'}</dd></div>
                <div><dt>Область проверки</dt><dd>Публичный Docker Hub<br />Linux amd64 · образ</dd></div>
              </dl>
              <div className="workbench-v2__eligibility" role="status">
                <strong>Доступность запуска</strong>
                <p>{demo ? 'В демо реальный запуск отключён.' : !live ? 'Нужна подтверждённая сессия.'
                  : eligibilityAccessError === 401 ? 'Сессия недействительна. Войдите заново.'
                    : eligibilityAccessError === 403 ? 'Аккаунту не выдан доступ к сканированию.'
                      : !imageReference ? 'Выберите образ — затем проверим допуск.'
                        : eligibilityBusy ? 'Проверяем доступность выбранной версии…'
                          : admissionWaiting || eligibilityWaiting ? 'Сервер просит подождать. Время повтора указано в подтверждении.'
                            : !recoveryEligible ? 'Предыдущий запуск не подтверждён. Проверьте список и допуск вручную.'
                              : selectionEligible ? 'Выбранные проверки доступны. Перед запуском проверим ещё раз.'
                                : localEligibility?.imageReference === imageReference && !localEligibility.eligible
                                  ? localEligibility.failureDetail ? failureDetailMessage(localEligibility.failureDetail)
                                    : `Запуск недоступен: ${{ READY: 'проверяем доступность', UNSUPPORTED_SCAN: 'образ или набор проверок не поддерживается', SCANNER_UNAVAILABLE: 'сканер недоступен', DB_UNAVAILABLE: 'база уязвимостей недоступна' }[localEligibility.reason]}.`
                                  : 'Доступность выбранных проверок пока не подтверждена.'}</p>
              </div>
              {eligibilityError ? <p role="alert">{eligibilityError}</p> : null}
              {eligibilityAccessError === 401 ? <Link className="workbench-v2__text-link" to="/login" state={{ returnTo: '/scans/new' }}>Войдите заново</Link> : null}
              <p className="workbench-v2__help">Пустой результат не гарантирует безопасность. Непроверенные области будут отмечены в отчёте.</p>
              <ScanInfoDialog title="Ограничения проверки" description="Что проверяем и почему некоторые образы могут быть недоступны.">
                <p>Ограничены размер образа и отдельных файлов, число слоёв, время обработки и временное место на диске. Найденная в каталоге версия может не пройти эти ограничения; выберите меньшую сборку, если сервер сообщает о превышении.</p>
                <p>Проверка уязвимостей зависит от доступной базы и поддерживаемых пакетов. Проверка настроек читает пользователя запуска из образа, но не исследует Dockerfile, права работающего контейнера или сервер.</p>
                <p>ИИ-объяснение включается отдельно в отчёте. Перед передачей данных внешнему провайдеру запросим согласие.</p>
              </ScanInfoDialog>
              {!demo ? <Link className="workbench-v2__text-link" to="/demo/scans/partial-demo">Посмотреть пример отчёта без запуска</Link> : null}
            </aside>
            <section className="workbench-v2__section workbench-v2__confirmation" aria-labelledby="confirmation-title">
            <h2 id="confirmation-title" ref={confirmationTitle} tabIndex={-1}>
              <span className="workbench-v2__step">3</span> Подтверждение
            </h2>
            <p className="workbench-v2__help">Перед запуском сверьте образ и выбранные проверки.</p>
            <label className="workbench-v2__consent">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy}
                onChange={onConsentChange}
              />
              <span>
                Подтверждаю выбранную цель и область:{' '}
                <strong>{imageReference || 'цель не указана'} · {scanChecks.filter(item => checks.includes(item)).map(check => scanCheckLabels[check]).join(', ') || 'проверки не выбраны'}</strong>
              </span>
            </label>
            <p className="sr-only" role="status" aria-live="polite" aria-atomic="true" aria-label="Ожидание сервера">
              {wait ? `${waitLabel}: ${wait.until > Date.now() ? 'повтор пока недоступен; дождитесь окончания ожидания.' : 'можно повторить вручную.'} Это не гарантия доступности; автоматического запуска нет.` : ''}
            </p>
            {wait ? <p className="scan-create-page__wait">
              {waitLabel}:
              {waitSeconds > 0 ? ` повтор не раньше чем через ${waitSeconds} с.` : ' можно повторить вручную.'} Это не гарантия доступности; автоматического запуска нет.
            </p> : null}
            {!demo && live ? (
              <Button
                type="button"
                variant="secondary"
                className="max-w-full justify-self-start text-sm aria-disabled:cursor-wait aria-disabled:opacity-60"
                disabled={busy || eligibilityWaiting || admissionWaiting || eligibilityAccessError === 401}
                aria-disabled={eligibilityBusy || undefined}
                onClick={() => {
                  if (!eligibilityBusy) onRefreshEligibility();
                }}
              >
                Проверить доступность снова
              </Button>
            ) : null}
            <button
              className="workbench-v2__primary"
              type="submit"
              disabled={demo || !live || !confirmed || !checks.length || busy || eligibilityAccessError !== null || !recoveryEligible || admissionWaiting ||
                (eligibilityWaiting && !samePendingAttempt) || (!samePendingAttempt && !selectionEligible)}
              title={demo ? 'Демо не запускает реальные сканы' : undefined}
              aria-describedby="scan-launch-help"
            >
              {demo || !live ? 'Запуск недоступен' : busy ? 'Запускаем…' : 'Запустить проверку'}
              <ShieldCheck size={18} aria-hidden="true" />
            </button>
            <p id="scan-launch-help" role="status">
              {demo ? 'Демо: запуск реальной проверки отключён.' : !live ? 'Для запуска войдите в аккаунт.'
                : busy ? 'Запускаем проверку, дождитесь подтверждения.'
                : !imageReference ? 'Сначала выберите образ.'
                : eligibilityAccessError !== null ? 'Доступ к запуску не подтверждён. Проверьте сообщение выше.'
                : eligibilityBusy ? 'Проверяем доступность выбранного образа.'
                : admissionWaiting || eligibilityWaiting ? 'Сервер просит подождать. Время повтора указано выше.'
                : !checks.length ? 'Выберите хотя бы одну проверку.'
                : !recoveryEligible ? 'Исход предыдущего запуска не подтверждён. Проверьте список и доступность перед повтором.'
                : !samePendingAttempt && !selectionEligible ? 'Доступность выбранных проверок пока не подтверждена.'
                : !confirmed ? 'Подтвердите выбранный образ и проверки.' : 'Можно запускать. Доступ повторно проверит сервер.'}
            </p>
            {error ? <div className="scan-create-page__error" role="alert"><p>{error}</p><Link to={demo ? '/demo/scans' : '/scans'}>Проверить список перед повтором</Link></div> : null}
            <p className="workbench-v2__help">Точная проверенная сборка появится в отчёте после подтверждения сервером.</p>
            {demo ? (
              <Link className="workbench-v2__text-link" to="/demo/scans/partial-demo">
                Посмотреть пример отчёта
              </Link>
            ) : null}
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
