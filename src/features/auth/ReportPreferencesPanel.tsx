import { useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import {
  persistReportPreferences,
  readReportPreferences,
  readReportPreferencesSyncStatus,
  REPORT_AUTOMATION_REVISION,
  retryReportPreferences,
  saveReportPreferences,
  useReportPreferences,
  useReportPreferencesSyncStatus,
  type ReportPreferences,
  type ReportPreferencesInput,
} from '@/shared/api/preferences/reportPreferences';
import { OpenAiDisclosure } from '@/features/scans/OpenAiDisclosure';
import './ReportPreferencesPanel.css';

type Choice = Pick<ReportPreferencesInput, 'language' | 'autoSummary'>;
type SubmittedChoice = Choice & { generation: number };
type FocusHandoff = { action: 'save' | 'retry'; generation: number; element: HTMLElement };

type PreferencesView = {
  session: ReturnType<typeof scanSession>;
  source: ReportPreferences;
  choice: Choice | null;
};
type SuspendedView = PreferencesView & {
  termsOpen: boolean;
  focus: { id: string; guard: AbortController } | null;
};
export type ReportPreferencesSuspension = SuspendedView | 'stale' | null;

function currentBaseline({ session, source }: PreferencesView) {
  const current = scanSession();
  return (
    session.subject === current.subject &&
    session.generation === current.generation &&
    readReportPreferencesSyncStatus() === 'ready' &&
    readReportPreferences() === source
  );
}

async function freshBaselineMatches({ session, source }: SuspendedView, signal: AbortSignal) {
  try {
    // Verify the shared fields without publishing a new snapshot or touching any device grants.
    const response = await fetch('/api/v1/auth/report-preferences', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (response.status !== 200) return false;
    const value: unknown = await response.json();
    return (
      value !== null && typeof value === 'object' && Object.keys(value).length === 4 &&
      'subject' in value && value.subject === session.subject &&
      'language' in value && value.language === source.language &&
      'autoSummary' in value && value.autoSummary === source.autoSummary &&
      'revision' in value && value.revision === source.revision
    );
  } catch {
    return false;
  }
}

function ownsFocus(panel: HTMLElement, target: HTMLElement) {
  const outer = panel.parentElement;
  return panel.contains(target) || (outer?.tagName === 'DETAILS' && outer.firstElementChild === target);
}

function suspendFocus(panel: HTMLElement) {
  const doc = panel.ownerDocument;
  const target = doc.activeElement;

  if (!(target instanceof HTMLElement) || !target.id || !ownsFocus(panel, target)) return null;

  const guard = new AbortController();
  const cancel = () => guard.abort();
  const options = { capture: true, signal: guard.signal };
  for (const event of ['focusin', 'pointerdown', 'keydown']) doc.addEventListener(event, cancel, options);
  doc.defaultView?.addEventListener('blur', cancel, { signal: guard.signal });
  return { id: target.id, guard };
}

function restoreFocus(panel: HTMLElement, id: string) {
  const doc = panel.ownerDocument;

  if (!doc.hasFocus() || doc.activeElement !== doc.body) return;
  const target = doc.getElementById(id);
  if (!target || !ownsFocus(panel, target) || target.matches(':disabled')) return;
  // A summary is visible when its own details is closed, but not when an ancestor is closed.
  const container = target.tagName === 'SUMMARY' ? target.parentElement?.parentElement : target;

  if (!container?.closest('details:not([open])')) target.focus({ preventScroll: true });
}

export function ReportPreferencesPanel({
  subject,
  disabled = false,
  suspension,
  canSuspend,
}: {
  subject: string;
  disabled?: boolean;
  suspension?: RefObject<ReportPreferencesSuspension>;
  canSuspend?: () => boolean;
}) {
  const preferences = useReportPreferences();
  const status = useReportPreferencesSyncStatus();
  const session = scanSession();
  const [draft, setDraft] = useState<{ source: ReportPreferences; choice: Choice } | null>(null);
  const [feedback, setFeedback] = useState<{ source: ReportPreferences; failed: boolean } | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedChoice | null>(null);
  const [revalidation, setRevalidation] = useState<ReportPreferencesSuspension | 'checking'>(
    suspension ? 'checking' : null,
  );
  const view = useRef<PreferencesView | null>(null);
  const panel = useRef<HTMLElement>(null);
  const focusHandoff = useRef<FocusHandoff | null>(null);
  const loadNotice = useRef<HTMLParagraphElement>(null);
  const saveNotice = useRef<HTMLParagraphElement>(null);
  const languageField = useRef<HTMLSelectElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const active = session.subject === subject;
  const standalone = status === 'standalone';
  const locked = !active || disabled || (!standalone && status !== 'ready');
  const currentFeedback = feedback?.source === preferences ? feedback : null;
  const pendingChoice = active && submitted?.generation === session.generation ? submitted : null;
  // The store stays fail-closed; only this form shows the submitted language and toggle while saving.
  const selection = status === 'saving' && pendingChoice
    ? pendingChoice
    : draft?.source === preferences ? draft.choice : preferences;
  const paidConsent = preferences.moduleApiSummaryConsent ?? preferences.openAiSummaryConsent;
  const savedMessage = standalone ? 'Настройки сохранены для аккаунта в этом браузере.' : 'Настройки сохранены.';
  const saveMessage = status === 'saving'
    ? 'Сохраняем настройки…'
    : currentFeedback?.failed === false ? savedMessage : null;

  useLayoutEffect(() => {
    const handoff = focusHandoff.current;
    if (!handoff) return;
    if (!active || disabled || handoff.generation !== session.generation) {
      focusHandoff.current = null;
      return;
    }

    const pendingNotice = handoff.action === 'save'
      ? status === 'saving' && saveNotice.current
      : status === 'loading' && loadNotice.current;
    const { activeElement, body } = handoff.element.ownerDocument;
    if (pendingNotice) {
      // Native disable/removal can drop the triggering button's focus before this effect.
      const triggerLostFocus = activeElement === body &&
        (!handoff.element.isConnected || handoff.element.matches(':disabled'));
      if (activeElement !== handoff.element && !triggerLostFocus) {
        focusHandoff.current = null;
        return;
      }
      handoff.element = pendingNotice;
      pendingNotice.focus();
      return;
    }

    focusHandoff.current = null;
    // The notices stay mounted so completion never has to reclaim focus from body.
    if (activeElement !== handoff.element) return;
    if (status === 'error') retryButton.current?.focus();
    if (status === 'ready') (handoff.action === 'save' ? saveButton : languageField).current?.focus();
  }, [active, disabled, session.generation, status]);

  useLayoutEffect(() => {
    if (!suspension) return;
    const previous = suspension.current;
    if (previous === 'stale') {
      setRevalidation('stale');
      return;
    }
    if (!previous || disabled || previous.session.subject !== subject || !currentBaseline(previous)) {
      previous?.focus?.guard.abort();
      suspension.current = null;
      setRevalidation(null);
      return;
    }
    if (canSuspend?.()) return;

    setRevalidation('checking');
    const controller = new AbortController();
    void freshBaselineMatches(previous, controller.signal).then((matches) => {
      if (controller.signal.aborted || suspension.current !== previous || canSuspend?.()) return;
      if (matches && currentBaseline(previous)) {
        setRevalidation(previous);
        return;
      }
      previous.focus?.guard.abort();
      // The shared store still owns writes. Do not offer the old values for saving if the fresh read disagrees.
      suspension.current = matches ? null : 'stale';
      setRevalidation(suspension.current);
    });
    return () => controller.abort();
  }, [canSuspend, disabled, preferences, session.generation, status, subject, suspension]);

  useLayoutEffect(() => {
    if (!revalidation || typeof revalidation === 'string') return;
    setRevalidation(null);
    if (suspension?.current !== revalidation || canSuspend?.()) return;
    suspension.current = null;
    const { choice, focus, source, termsOpen } = revalidation;
    const focusId = focus && !focus.guard.signal.aborted ? focus.id : null;
    focus?.guard.abort();
    if (disabled || !currentBaseline(revalidation)) return;

    if (choice) setDraft({ source, choice });
    const element = panel.current;
    const terms = element?.querySelector<HTMLDetailsElement>('#report-preferences-terms');
    if (terms) terms.open = termsOpen;
    if (focusId && element) restoreFocus(element, focusId);
  }, [canSuspend, disabled, revalidation, suspension]);

  useLayoutEffect(() => {
    const choice = draft?.source === preferences ? draft.choice : null;
    const unsaved = choice && (choice.language !== preferences.language || choice.autoSummary !== preferences.autoSummary);
    view.current = suspension && !locked && status === 'ready' && revalidation === null
      ? { session, source: preferences, choice: unsaved ? choice : null }
      : null;
  });

  useLayoutEffect(() => {
    const element = panel.current;
    return () => {
      // Capture the last committed view before the account gate removes its DOM.
      const previous = view.current;
      if (!element || !suspension || suspension.current || !canSuspend?.() || !previous) return;
      if (!currentBaseline(previous)) return;
      const termsOpen = element.querySelector<HTMLDetailsElement>('#report-preferences-terms')?.open ?? false;
      const focus = suspendFocus(element);
      if (previous.choice || termsOpen || focus) suspension.current = { ...previous, termsOpen, focus };
    };
  }, [canSuspend, suspension]);

  function ownFocus(action: FocusHandoff['action'], element: HTMLButtonElement | null) {
    focusHandoff.current = element && element.ownerDocument.activeElement === element
      ? { action, generation: session.generation, element }
      : null;
  }

  function releaseFocus() {
    focusHandoff.current = null;
  }

  function retry() {
    if (!active || disabled || readReportPreferences() !== preferences || readReportPreferencesSyncStatus() !== 'error') return;
    ownFocus('retry', retryButton.current);
    retryReportPreferences();
  }

  function select(patch: Partial<Choice>) {
    setDraft({
      source: preferences,
      choice: { language: selection.language, autoSummary: selection.autoSummary, ...patch },
    });
    setFeedback(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || readReportPreferences() !== preferences || readReportPreferencesSyncStatus() !== status) return;
    const next = {
      language: selection.language,
      autoSummary: selection.autoSummary,
      ...(selection.autoSummary && preferences.openAiSummaryConsent
        ? { openAiSummaryConsent: preferences.openAiSummaryConsent }
        : {}),
      ...(selection.autoSummary && preferences.moduleApiSummaryConsent
        ? { moduleApiSummaryConsent: preferences.moduleApiSummaryConsent }
        : {}),
    };
    const choice = { generation: session.generation, language: next.language, autoSummary: next.autoSummary };
    setFeedback(null);
    if (!standalone) {
      setSubmitted(choice);
      ownFocus('save', saveButton.current);
    }
    const saved = standalone ? saveReportPreferences(next, session) : await persistReportPreferences(next, session);
    if (!standalone) setSubmitted((pending) => pending === choice ? null : pending);
    const current = scanSession();
    if (session.subject !== current.subject || session.generation !== current.generation) return;
    setFeedback({ source: readReportPreferences(), failed: !saved });
  }

  if (revalidation === 'checking' || revalidation === 'stale') {
    return (
      <section ref={panel} className="report-preferences" aria-label="Настройки отчётов">
        {revalidation === 'checking' ? (
          <p role="status">Проверяем настройки отчётов…</p>
        ) : (
          <>
            <p role="alert">
              Не удалось подтвердить прежние настройки отчётов. Обновите страницу, чтобы загрузить актуальные.
            </p>
            <button type="button" className="demo-auth__text-link" onClick={() => window.location.reload()}>
              Обновить страницу
            </button>
          </>
        )}
      </section>
    );
  }

  return (
    <section ref={panel} className="report-preferences" aria-label="Настройки отчётов">
      {standalone ? <p>Настройки для аккаунта в этом браузере.</p> : null}
      <p
        className="report-preferences__notice"
        ref={loadNotice}
        tabIndex={-1}
        onBlur={releaseFocus}
        role={status === 'loading' ? 'status' : undefined}
      >
        {status === 'loading' ? 'Загружаем настройки…' : null}
      </p>
      {status === 'error' ? (
        <div role="alert" className="demo-auth__error">
          <p>{pendingChoice || currentFeedback?.failed ? 'Не удалось подтвердить сохранение.' : 'Не удалось загрузить настройки.'}</p>
          <button
            ref={retryButton}
            type="button"
            className="demo-auth__text-link"
            onClick={retry}
            disabled={!active || disabled}
          >
            Загрузить снова
          </button>
        </div>
      ) : null}
      <form onSubmit={(event) => { void save(event); }} aria-busy={status === 'saving'}>
        <label htmlFor="report-preferences-language">Язык исходных описаний уязвимостей</label>
        <select
          ref={languageField}
          id="report-preferences-language"
          aria-describedby="report-preferences-language-description"
          value={selection.language}
          disabled={locked}
          onChange={(event) => select({ language: event.target.value as ReportPreferencesInput['language'] })}
        >
          <option value="original">Оригинал</option>
          <option value="ru">Русский</option>
        </select>

        <p id="report-preferences-language-description">
          Переводятся только описания уязвимостей из источников, не ответы ИИ.
        </p>

        <label htmlFor="report-preferences-summary">ИИ-разбор</label>
        <select
          id="report-preferences-summary"
          value={selection.autoSummary ? 'on' : 'off'}
          disabled={locked}
          onChange={(event) => select({ autoSummary: event.target.value === 'on' })}
        >
          <option value="off">Выключен</option>
          <option value="on">Включён — разбирать новые отчёты автоматически</option>
        </select>

        <div
          id="report-preferences-disclosure"
          className="report-preferences__disclosure"
          data-automation-revision={REPORT_AUTOMATION_REVISION}
        >
          {paidConsent ? (
            <>
              <OpenAiDisclosure disclosure={paidConsent.disclosure} />
              <p>
                Согласие для {paidConsent.disclosure.provider} действует на этом устройстве. При смене условий подтвердите его в отчёте.
              </p>
            </>
          ) : null}
          {selection.autoSummary ? (
            <p>
              Находки, имена пакетов и версии передаются внешней модели. Она может хранить эти данные.
              {!paidConsent ? ' Для OpenAI или ModuleAPI отдельно подтвердите согласие в отчёте.' : ''}
            </p>
          ) : null}
          {selection.language === 'ru' ? (
            <p>
              Сохраняя «Русский», вы разрешаете передать внешнему ИИ только исходные заголовок и описание
              выбранной уязвимости для перевода. Данные могут сохраняться.
            </p>
          ) : null}
          <details id="report-preferences-terms">
            <summary id="report-preferences-terms-summary">Условия ИИ-разбора и перевода</summary>
            <p>
              Сохранение включённого ИИ-разбора разрешает автоматически передавать очищенные находки, имена
              пакетов, установленные и сообщённые исправленные версии и покрытие проверок. Свободный текст
              находок, ссылки, учётные данные, переменные окружения и исходный вывод сканеров исключены; имена
              пакетов и версии — санитизированные факты сканера. Разбор запрашивается один раз для отчёта и
              текущей политики. После ошибки или отмены браузер не повторяет POST автоматически. Для
              ИИ-разбора ModuleAPI сервер может выполнить не более 1 автоматической попытки исправления
              формата — только при content / invalid_json, не при HTTP-ошибках (включая 429), сетевых или
              других сбоях. На один разбор возможно до 2 запросов к ModuleAPI, каждый учитывается отдельно.
              Новая версия политики требует нового согласия; прежнее согласие не действует. Это ответ модели,
              не гарантия безопасности или устранения уязвимостей.
            </p>
            <p>
              Разбор по прежнему профилю и отдельный перевод используют профиль ниже; это не разрешение OpenAI
              или ModuleAPI. Сохранение «Русский» разрешает ограниченный автоматический перевод только
              исходных заголовка и описания выбранной уязвимости (advisory), не всего отчёта. Эти данные
              передаются через OpenRouter только модели Dots (dots-studio/dots-3-note-preview:free),
              провайдеру Atlas Cloud (atlas-cloud/fp8), только в согласованном режиме, без автоматической
              замены модели или провайдера. Провайдер декларирует отсутствие обучения (no-training), но не
              отсутствие хранения: запросы могут сохраняться, это не Zero Data Retention (ZDR). Декларация и
              одобрение оператора не доказывают соблюдение; качество в продукте ещё не проверено.
            </p>
            <p>
              Результат — машинная интерпретация, а не подтверждение безопасности. Доступность определяется
              сервером; лимиты ИИ показаны в аккаунте. Смена модели, провайдера, состава передаваемых данных
              или условий требует новой версии согласия: прежняя версия отключает автоматику до повторного
              сохранения.
            </p>
            <p>
              До сохранения выбора внешняя отправка не разрешена. Чтобы отключить авторазбор, выберите
              «Выключен» в настройке «ИИ-разбор» и сохраните. Для отключения перевода выберите «Оригинал» и
              сохраните. Это останавливает будущие автоматические запросы, но не отзывает уже отправленные
              данные. Пароли, ключи и содержимое отчётов не входят в настройки.
            </p>
          </details>
        </div>
        <p
          className="report-preferences__notice"
          ref={saveNotice}
          tabIndex={-1}
          onBlur={releaseFocus}
          role={saveMessage ? 'status' : undefined}
        >
          {saveMessage}
        </p>
        {status !== 'error' && currentFeedback?.failed ? (
          <p role="alert" className="demo-auth__error">Не удалось сохранить настройки.</p>
        ) : null}
        <button id="report-preferences-save" ref={saveButton} className="demo-auth__submit" type="submit" disabled={locked}>
          {status === 'saving' ? 'Сохраняем…' : 'Сохранить настройки отчётов'}
        </button>
      </form>
    </section>
  );
}
