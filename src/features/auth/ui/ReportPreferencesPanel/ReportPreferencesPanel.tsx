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
} from '@/shared/api/preferences/reportPreferences';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { Button } from '@/shared/ui/actions/Button';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import {
  preferenceForm,
  preparePreferenceSubmission,
  type Choice,
  type Draft,
  type Feedback,
  type ReportPreferencesEdit,
  type ReportPreferencesSuspension,
  type Revalidation,
} from './preferenceForm';
import { usePreferenceFocus } from './usePreferenceFocus';
import { usePreferenceSuspension } from './usePreferenceSuspension';
import './ReportPreferencesPanel.css';

export type { ReportPreferencesEdit, ReportPreferencesSuspension } from './preferenceForm';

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
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const localEdit = useRef<ReportPreferencesEdit>(null);
  const edit = submittedEdit ?? localEdit;
  const [revalidation, setRevalidation] = useState<Revalidation>(suspension ? 'checking' : null);
  const active = session.subject === subject;
  const submitted = active && edit.current?.generation === session.generation ? edit.current : null;
  const {
    standalone,
    checking,
    unavailable,
    locked,
    currentDraft,
    selection,
    dirty,
    leaveRisk,
    needsConfirmation,
    confirmationLabel,
    missingConfirmation,
    saveMessage,
    toastMessage,
  } = preferenceForm({
    preferences,
    status,
    generation: session.generation,
    disabled: !active || disabled,
    draft,
    submitted,
    revalidation,
    feedback,
  });

  useLayoutEffect(() => {
    if (checking) {
      return;
    }

    onLeaveRiskChange?.(active && leaveRisk && revalidation !== 'stale' ? session.generation : null);
  }, [active, checking, leaveRisk, onLeaveRiskChange, revalidation, session.generation]);
  useErrorToast(
    active && (visible || submitted) && !checking ? toastMessage : null,
    unavailable || (status === 'error' && submitted) ? retryFromToast : undefined,
    unavailable ? 'Повторить' : 'Проверить',
  );
  useLayoutEffect(() => {
    if (!locked && visible && revalidation === null) {
      onAnchorReady?.();
    }
  }, [locked, visible, revalidation, onAnchorReady]);

  const { loadNotice, saveNotice, languageField, saveButton, ownFocus, releaseFocus } = usePreferenceFocus({
    active,
    disabled,
    visible,
    generation: session.generation,
    status,
    missingConfirmation,
  });
  const { panel, retryCheck } = usePreferenceSuspension(
    { session, source: preferences, choice: dirty ? currentDraft : null },
    {
      subject,
      disabled,
      locked,
      status,
      suspension,
      canSuspend,
      edit,
      revalidation,
      setRevalidation,
      setDraft,
    },
  );

  function retryFromToast() {
    if (!active || disabled || checking || readReportPreferencesSyncStatus() !== status) {
      return;
    }

    if (!visible) {
      onExpand?.();
    }

    if (unavailable) {
      retryCheck();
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
      readReportPreferencesSyncStatus() !== status ||
      checking
    ) {
      return;
    }

    if (unavailable) {
      retryCheck();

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

    const { next, submission } = preparePreferenceSubmission(selection, preferences, session.generation);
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
          onChange={(event) => select({ language: event.target.value as Choice['language'] })}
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
