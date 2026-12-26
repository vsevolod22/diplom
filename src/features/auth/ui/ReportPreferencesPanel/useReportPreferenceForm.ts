import { useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import {
  persistReportPreferences,
  readReportPreferences,
  readReportPreferencesSyncStatus,
  retryReportPreferences,
  saveReportPreferences,
  useReportPreferences,
  useReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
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

export type PreferenceFormOptions = {
  subject: string;
  disabled?: boolean;
  visible?: boolean;
  suspension?: RefObject<ReportPreferencesSuspension>;
  canSuspend?: () => boolean;
  submittedEdit?: RefObject<ReportPreferencesEdit>;
  onAnchorReady?: () => void;
  onExpand?: () => void;
  onLeaveRiskChange?: (generation: number | null) => void;
};

export function useReportPreferenceForm({
  subject,
  disabled = false,
  visible = true,
  suspension,
  canSuspend,
  submittedEdit,
  onAnchorReady,
  onExpand,
  onLeaveRiskChange,
}: PreferenceFormOptions) {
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
  const form = preferenceForm({
    preferences,
    status,
    generation: session.generation,
    disabled: !active || disabled,
    draft,
    submitted,
    revalidation,
    feedback,
  });
  const { standalone, checking, unavailable, locked, currentDraft, selection, dirty, leaveRisk } = form;

  useLayoutEffect(() => {
    if (checking) {
      return;
    }

    onLeaveRiskChange?.(active && leaveRisk && revalidation !== 'stale' ? session.generation : null);
  }, [active, checking, leaveRisk, onLeaveRiskChange, revalidation, session.generation]);
  useErrorToast(
    active && (visible || submitted) && !checking ? form.toastMessage : null,
    unavailable || (status === 'error' && submitted) ? retryFromToast : undefined,
    unavailable ? 'Повторить' : 'Проверить',
  );
  useLayoutEffect(() => {
    if (!locked && visible && revalidation === null) {
      onAnchorReady?.();
    }
  }, [locked, visible, revalidation, onAnchorReady]);

  const focus = usePreferenceFocus({
    active,
    disabled,
    visible,
    generation: session.generation,
    status,
    missingConfirmation: form.missingConfirmation,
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
        focus.ownFocus('retry', trigger);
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

  function confirm(confirmed: boolean) {
    if (currentDraft) {
      setDraft({
        source: preferences,
        generation: session.generation,
        choice: { ...currentDraft, confirmed },
      });
    }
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
      focus.ownFocus('retry', focus.saveButton.current);
      retryReportPreferences();

      return;
    }

    if (locked || form.missingConfirmation) {
      return;
    }

    const { next, submission } = preparePreferenceSubmission(selection, preferences, session.generation);
    setFeedback(null);

    if (!standalone) {
      setDraft(null);
      edit.current = submission;
      focus.ownFocus('save', focus.saveButton.current);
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

  return { form, status, panel, focus, visible, stale: revalidation === 'stale', select, confirm, save };
}
