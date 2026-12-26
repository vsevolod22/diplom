import { useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { checkRemotePreferenceBaseline } from '@/shared/api/preferences/reportPreferenceBaseline';
import {
  acceptUpdatedReportPreferences,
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
  type ReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { Button } from '@/shared/ui/actions/Button';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import './ReportPreferencesPanel.css';

type Choice = Pick<ReportPreferencesInput, 'language' | 'autoSummary'>;
type DraftChoice = Choice & { confirmed: boolean };
type Draft = { source: ReportPreferences; choice: DraftChoice; generation: number };
export type ReportPreferencesEdit = {
  source: ReportPreferences;
  choice: Choice;
  generation: number;
  failed: boolean;
  conflict?: boolean;
} | null;
type FocusHandoff = { action: 'save' | 'retry'; generation: number; element: HTMLElement };

type PreferencesView = {
  session: ReturnType<typeof scanSession>;
  source: ReportPreferences;
  choice: DraftChoice | null;
};
type SuspendedView = PreferencesView & {
  focus: { id: string; guard: AbortController } | null;
};
export type ReportPreferencesSuspension = SuspendedView | 'stale' | null;

function choicesDiffer(choice: Choice, preferences: ReportPreferences) {
  return choice.language !== preferences.language || choice.autoSummary !== preferences.autoSummary;
}

function reconcileDraft(
  preferences: ReportPreferences,
  status: ReportPreferencesSyncStatus,
  generation: number,
  draft: Draft | null,
  restoredDraft: DraftChoice | null,
  submitted: ReportPreferencesEdit,
) {
  // The account gate may have remounted this panel before the saving promise resolves.
  const conflict =
    submitted &&
    (submitted.conflict ||
      (!submitted.failed && status === 'ready' && choicesDiffer(submitted.choice, preferences)));
  let failedDraft: DraftChoice | null = null;

  if (submitted && (conflict || submitted.failed || status === 'error')) {
    // Keep only fields edited locally; untouched fields follow the latest account settings.
    const { choice, source } = submitted;
    failedDraft = {
      language: choice.language === source.language ? preferences.language : choice.language,
      autoSummary: choice.autoSummary === source.autoSummary ? preferences.autoSummary : choice.autoSummary,
      confirmed: false,
    };
  }

  const deviceChange =
    !submitted &&
    status === 'ready' &&
    draft?.generation === generation &&
    !choicesDiffer(draft.source, preferences) &&
    draft.source.revision === preferences.revision;
  let currentDraft = restoredDraft ?? failedDraft;

  if (draft?.source === preferences) {
    currentDraft = draft.choice;
  } else if (deviceChange) {
    // A device grant changed. Retain the local choice in this session only, never its confirmation.
    currentDraft = { ...draft.choice, confirmed: false };
  }

  return { conflict, failedDraft, currentDraft };
}

function currentBaseline({ session, source }: PreferencesView) {
  const current = scanSession();

  return (
    session.subject === current.subject &&
    session.generation === current.generation &&
    readReportPreferencesSyncStatus() === 'ready' &&
    readReportPreferences() === source
  );
}

function ownsFocus(panel: HTMLElement, target: HTMLElement) {
  const outer = panel.parentElement;

  return panel.contains(target) || (outer?.tagName === 'DETAILS' && outer.firstElementChild === target);
}

function suspendFocus(panel: HTMLElement) {
  const doc = panel.ownerDocument;
  const target = doc.activeElement;

  if (!(target instanceof HTMLElement) || !target.id || !ownsFocus(panel, target)) {
    return null;
  }

  const guard = new AbortController();
  const cancel = () => guard.abort();
  const options = { capture: true, signal: guard.signal };
  for (const event of ['focusin', 'pointerdown', 'keydown', 'wheel', 'touchstart']) {
    doc.addEventListener(event, cancel, options);
  }
  doc.defaultView?.addEventListener('blur', cancel, { signal: guard.signal });

  return { id: target.id, guard };
}

function restoreFocus(panel: HTMLElement, id: string) {
  const doc = panel.ownerDocument;

  if (!doc.hasFocus() || doc.activeElement !== doc.body) {
    return;
  }

  const target = doc.getElementById(id);

  if (!target || !ownsFocus(panel, target) || target.matches(':disabled')) {
    return;
  }

  // A summary is visible when its own details is closed, but not when an ancestor is closed.
  const container = target.tagName === 'SUMMARY' ? target.parentElement?.parentElement : target;

  if (container?.closest('details:not([open])')) {
    return;
  }

  target.focus({ preventScroll: true });
  const bounds = target.getBoundingClientRect();

  if (bounds.top < 6 || bounds.bottom > doc.documentElement.clientHeight - 6) {
    target.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }
}

export function ReportPreferencesPreview() {
  const preferences = useReportPreferences();
  const status = useReportPreferencesSyncStatus();

  if (status !== 'ready' && status !== 'standalone') {
    return null;
  }

  return (
    <span className="demo-auth__disclosure-description">
      <span className="block">Язык описаний: {preferences.language === 'ru' ? 'Русский' : 'Оригинал'}</span>
      <span className="block">
        Автоматический ИИ-разбор: {preferences.autoSummary ? 'Включён' : 'Выключен'}
      </span>
    </span>
  );
}

export function ReportPreferencesPanel({
  subject,
  disabled = false,
  visible = true,
  suspension,
  canSuspend,
  submittedEdit,
  onAnchorReady,
  onExpand,
  onLeaveRiskChange,
}: {
  subject: string;
  disabled?: boolean;
  visible?: boolean;
  suspension?: RefObject<ReportPreferencesSuspension>;
  canSuspend?: () => boolean;
  submittedEdit?: RefObject<ReportPreferencesEdit>;
  onAnchorReady?: () => void;
  onExpand?: () => void;
  onLeaveRiskChange?: (generation: number | null) => void;
}) {
  const preferences = useReportPreferences();
  const status = useReportPreferencesSyncStatus();
  const session = scanSession();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [feedback, setFeedback] = useState<{ source: ReportPreferences; failed: boolean } | null>(null);
  const localEdit = useRef<ReportPreferencesEdit>(null);
  const edit = submittedEdit ?? localEdit;
  const [revalidation, setRevalidation] = useState<ReportPreferencesSuspension | 'checking' | 'unavailable'>(
    suspension ? 'checking' : null,
  );
  const [checkAttempt, setCheckAttempt] = useState(0);
  const view = useRef<PreferencesView | null>(null);
  const panel = useRef<HTMLElement>(null);
  const focusHandoff = useRef<FocusHandoff | null>(null);
  const loadNotice = useRef<HTMLParagraphElement>(null);
  const saveNotice = useRef<HTMLParagraphElement>(null);
  const languageField = useRef<HTMLSelectElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const active = session.subject === subject;
  const standalone = status === 'standalone';
  const checking = revalidation === 'checking';
  const unavailable = revalidation === 'unavailable';
  const locked = !active || disabled || checking || unavailable || (!standalone && status !== 'ready');
  const currentFeedback = feedback?.source === preferences ? feedback : null;
  const submitted = active && edit.current?.generation === session.generation ? edit.current : null;
  const restoredDraft =
    typeof revalidation === 'object' && revalidation?.source === preferences ? revalidation.choice : null;
  const { conflict, failedDraft, currentDraft } = reconcileDraft(
    preferences,
    status,
    session.generation,
    draft,
    restoredDraft,
    submitted,
  );
  // The store stays fail-closed; only this form shows the submitted language and toggle while saving.
  const selection =
    submitted && status !== 'ready' && !standalone ? submitted.choice : (currentDraft ?? preferences);
  const dirty = choicesDiffer(selection, preferences);
  const leaveRisk =
    dirty || status === 'saving' || Boolean(submitted && (status === 'error' || status === 'loading'));
  useLayoutEffect(() => {
    if (checking) {
      return;
    }

    onLeaveRiskChange?.(active && leaveRisk && revalidation !== 'stale' ? session.generation : null);
  }, [active, checking, leaveRisk, onLeaveRiskChange, revalidation, session.generation]);
  const enablesTranslation = selection.language === 'ru' && preferences.language === 'original';
  const enablesSummary = selection.autoSummary && !preferences.autoSummary;
  const needsConfirmation = !locked && (enablesTranslation || enablesSummary);
  const missingConfirmation = needsConfirmation && !currentDraft?.confirmed;
  const confirmationLabel =
    enablesTranslation && enablesSummary
      ? 'Разрешаю передачу данных для перевода и ИИ-разбора'
      : enablesTranslation
        ? 'Разрешаю передачу данных для перевода'
        : 'Разрешаю передачу данных для автоматического ИИ-разбора';
  let saveMessage: string | null = null;
  let unsavedMessage: string | null = null;

  if (status === 'saving') {
    saveMessage = 'Сохраняем настройки…';
  } else if (status === 'ready' && failedDraft && !checking && !unavailable) {
    if (!dirty) {
      saveMessage = conflict ? 'Выбор совпадает с текущими настройками.' : 'Настройки сохранены.';
    } else if (conflict) {
      saveMessage = 'Настройки изменились в другом окне. Проверьте выбор и сохраните.';
    } else {
      const current = [
        selection.language !== preferences.language
          ? `Язык: ${preferences.language === 'ru' ? 'русский' : 'оригинал'}.`
          : '',
        selection.autoSummary !== preferences.autoSummary
          ? `Авторазбор ${preferences.autoSummary ? 'включён' : 'выключен'}.`
          : '',
      ]
        .filter(Boolean)
        .join(' ');
      unsavedMessage = `${current} Изменения не сохранены. Сохраните ещё раз.`;
    }
  } else if (currentFeedback?.failed === false) {
    saveMessage = 'Настройки сохранены.';
  }

  let errorMessage = '';

  if (unavailable) {
    errorMessage = 'Не удалось обновить настройки.';
  } else if (revalidation === 'stale') {
    errorMessage = 'Не удалось подтвердить настройки отчётов.';
  } else if (status === 'error') {
    errorMessage =
      submitted || currentFeedback?.failed
        ? 'Не удалось проверить сохранение.'
        : 'Не удалось загрузить настройки.';
  } else if (currentFeedback?.failed && !failedDraft) {
    errorMessage = 'Не удалось сохранить настройки.';
  }

  useErrorToast(
    active && (visible || submitted) && !checking ? errorMessage || unsavedMessage : null,
    unavailable || (status === 'error' && submitted) ? retryFromToast : undefined,
    unavailable ? 'Повторить' : 'Проверить',
  );

  useLayoutEffect(() => {
    if (!locked && visible && revalidation === null) {
      onAnchorReady?.();
    }
  }, [locked, visible, revalidation, onAnchorReady]);

  useLayoutEffect(() => {
    const handoff = focusHandoff.current;

    if (!handoff || !visible) {
      return;
    }

    if (!active || disabled || handoff.generation !== session.generation) {
      focusHandoff.current = null;

      return;
    }

    const pendingNotice =
      handoff.action === 'save'
        ? status === 'saving' && saveNotice.current
        : status === 'loading' && loadNotice.current;
    const { activeElement, body } = handoff.element.ownerDocument;

    if (pendingNotice) {
      // Native disable/removal can drop the triggering button's focus before this effect.
      const triggerLostFocus =
        activeElement === body && (!handoff.element.isConnected || handoff.element.matches(':disabled'));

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
    if (activeElement !== handoff.element) {
      return;
    }

    if (status === 'error') {
      saveButton.current?.focus();
    }

    if (status === 'ready') {
      (handoff.action === 'save' && !missingConfirmation ? saveButton : languageField).current?.focus();
    }
  }, [active, disabled, session.generation, status, visible, missingConfirmation]);

  useLayoutEffect(() => {
    if (!suspension) {
      return;
    }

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

    if (canSuspend?.()) {
      return;
    }

    if (previous.choice) {
      setDraft({ source: previous.source, choice: previous.choice, generation: previous.session.generation });
    }

    setRevalidation('checking');
    const controller = new AbortController();
    void checkRemotePreferenceBaseline(previous.session.subject, previous.source, controller.signal).then(
      (result) => {
        if (controller.signal.aborted || suspension.current !== previous || canSuspend?.()) {
          return;
        }

        if (result === 'same' && currentBaseline(previous)) {
          setRevalidation(previous);

          return;
        }

        previous.focus?.guard.abort();

        if (result === 'unavailable' && currentBaseline(previous)) {
          setRevalidation('unavailable');

          return;
        }

        if (typeof result === 'object' && currentBaseline(previous)) {
          suspension.current = null;

          if (previous.choice) {
            edit.current = {
              generation: previous.session.generation,
              source: previous.source,
              choice: previous.choice,
              failed: true,
              conflict: true,
            };
          }

          if (acceptUpdatedReportPreferences(previous.session, previous.source, result.updated)) {
            setRevalidation(null);

            return;
          }
        }

        // The shared store still owns writes. Do not offer the old values for saving if the fresh read disagrees.
        suspension.current = result === 'changed' ? 'stale' : null;
        setRevalidation(suspension.current);
      },
    );

    return () => controller.abort();
  }, [
    canSuspend,
    checkAttempt,
    disabled,
    edit,
    preferences,
    session.generation,
    status,
    subject,
    suspension,
  ]);

  useLayoutEffect(() => {
    if (!revalidation || typeof revalidation === 'string') {
      return;
    }

    setRevalidation(null);

    if (suspension?.current !== revalidation || canSuspend?.()) {
      return;
    }

    suspension.current = null;
    const { choice, focus, source } = revalidation;
    const focusId = focus && !focus.guard.signal.aborted ? focus.id : null;
    focus?.guard.abort();

    if (disabled || !currentBaseline(revalidation)) {
      return;
    }

    if (choice) {
      setDraft({ source, choice, generation: revalidation.session.generation });
    }

    const element = panel.current;

    if (focusId && element) {
      restoreFocus(element, focusId);
    }
  }, [canSuspend, disabled, revalidation, suspension]);

  useLayoutEffect(() => {
    const choice = currentDraft;
    view.current =
      suspension && !locked && status === 'ready' && revalidation === null
        ? { session, source: preferences, choice: dirty ? choice : null }
        : null;
  });

  useLayoutEffect(() => {
    const element = panel.current;

    return () => {
      // Capture the last committed view before the account gate removes its DOM.
      const previous = view.current;

      if (!element || !suspension || suspension.current || !canSuspend?.() || !previous) {
        return;
      }

      if (!currentBaseline(previous)) {
        return;
      }

      const focus = suspendFocus(element);

      if (previous.choice || focus) {
        suspension.current = { ...previous, focus };
      }
    };
  }, [canSuspend, suspension]);

  function ownFocus(action: FocusHandoff['action'], element: HTMLElement | null) {
    focusHandoff.current =
      element && element.ownerDocument.activeElement === element
        ? { action, generation: session.generation, element }
        : null;
  }

  function releaseFocus() {
    focusHandoff.current = null;
  }

  function retryFromToast() {
    if (!active || disabled || checking || readReportPreferencesSyncStatus() !== status) {
      return;
    }

    if (!visible) {
      onExpand?.();
    }

    if (unavailable) {
      setCheckAttempt((attempt) => attempt + 1);
    } else if (status === 'error') {
      const trigger = document.activeElement;

      if (trigger instanceof HTMLElement && trigger.closest('[data-sonner-toast]')) {
        ownFocus('retry', trigger);
      }

      retryReportPreferences();
    }
  }

  function select(patch: Partial<Choice>) {
    setDraft({
      source: preferences,
      generation: session.generation,
      choice: {
        language: selection.language,
        autoSummary: selection.autoSummary,
        ...patch,
        confirmed: false,
      },
    });
    edit.current = null;
    setFeedback(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      !active ||
      disabled ||
      readReportPreferences() !== preferences ||
      readReportPreferencesSyncStatus() !== status
    ) {
      return;
    }

    if (checking) {
      return;
    }

    if (unavailable) {
      setCheckAttempt((attempt) => attempt + 1);

      return;
    }

    if (status === 'error') {
      ownFocus('retry', saveButton.current);
      retryReportPreferences();

      return;
    }

    if (locked || missingConfirmation) {
      return;
    }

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
    const submission: NonNullable<ReportPreferencesEdit> = {
      generation: session.generation,
      source: preferences,
      choice: { language: next.language, autoSummary: next.autoSummary },
      failed: false,
    };
    setFeedback(null);

    if (!standalone) {
      setDraft(null);
      edit.current = submission;
      ownFocus('save', saveButton.current);
    }

    const saved = standalone
      ? saveReportPreferences(next, session)
      : await persistReportPreferences(next, session, preferences);

    if (edit.current === submission) {
      if (saved) {
        edit.current = null;
      } else {
        edit.current.failed = true;
        edit.current.conflict = readReportPreferencesSyncStatus() === 'ready';
      }
    }

    const current = scanSession();

    if (session.subject !== current.subject || session.generation !== current.generation) {
      return;
    }

    setFeedback({ source: readReportPreferences(), failed: !saved });
  }

  if (revalidation === 'stale') {
    return (
      <section ref={panel} className="report-preferences" aria-label="Настройки отчётов" hidden={!visible}>
        <button type="button" className="demo-auth__text-link" onClick={() => window.location.reload()}>
          Обновить страницу
        </button>
      </section>
    );
  }

  return (
    <section ref={panel} className="report-preferences" aria-label="Настройки отчётов" hidden={!visible}>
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
      <form
        onSubmit={(event) => {
          void save(event);
        }}
        aria-busy={status === 'saving'}
      >
        <label htmlFor="report-preferences-language">Язык исходных описаний уязвимостей</label>
        <select
          ref={languageField}
          id="report-preferences-language"
          value={selection.language}
          disabled={locked}
          onChange={(event) => select({ language: event.target.value as ReportPreferencesInput['language'] })}
        >
          <option value="original">Оригинал</option>
          <option value="ru">Русский</option>
        </select>

        <label htmlFor="report-preferences-summary">Автоматический ИИ-разбор</label>
        <select
          id="report-preferences-summary"
          value={selection.autoSummary ? 'on' : 'off'}
          disabled={locked}
          onChange={(event) => select({ autoSummary: event.target.value === 'on' })}
        >
          <option value="off">Выключен</option>
          <option value="on">Включён</option>
        </select>

        <div
          id="report-preferences-disclosure"
          className="report-preferences__disclosure"
          data-automation-revision={REPORT_AUTOMATION_REVISION}
        >
          <div className="report-preferences__links">
            <AgreementLink hash="scans" label="Условия проверок" />
            <AgreementLink hash="translation" label="Условия перевода" />
            <AgreementLink hash="summary" label="Условия ИИ-разбора" />
          </div>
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
        {needsConfirmation && currentDraft ? (
          <label className="demo-auth__confirmation">
            <input
              id="report-preferences-confirm"
              type="checkbox"
              checked={currentDraft.confirmed}
              onChange={(event) =>
                setDraft({
                  source: preferences,
                  generation: session.generation,
                  choice: { ...currentDraft, confirmed: event.target.checked },
                })
              }
            />
            <span>{confirmationLabel}</span>
          </label>
        ) : null}
        <Button
          id="report-preferences-save"
          data-click-key={unavailable || status === 'error' || status === 'loading' ? 'read' : 'save'}
          ref={saveButton}
          variant="account-primary"
          type="submit"
          disabled={
            !active ||
            disabled ||
            checking ||
            (locked && !unavailable && status !== 'error') ||
            missingConfirmation
          }
        >
          {checking
            ? 'Проверяем настройки…'
            : unavailable || status === 'error'
              ? 'Загрузить настройки'
              : 'Сохранить настройки отчётов'}
        </Button>
      </form>
    </section>
  );
}
