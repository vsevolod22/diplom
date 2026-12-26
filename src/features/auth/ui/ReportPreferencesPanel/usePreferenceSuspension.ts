import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { checkRemotePreferenceBaseline } from '@/shared/api/preferences/reportPreferenceBaseline';
import {
  acceptUpdatedReportPreferences,
  readReportPreferences,
  readReportPreferencesSyncStatus,
  type ReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
import type {
  Draft,
  PreferencesView,
  ReportPreferencesEdit,
  ReportPreferencesSuspension,
  Revalidation,
  SuspendedView,
} from './preferenceForm';
import { restoreFocus, suspendFocus } from './usePreferenceFocus';

type Options = {
  subject: string;
  disabled: boolean;
  locked: boolean;
  status: ReportPreferencesSyncStatus;
  suspension?: RefObject<ReportPreferencesSuspension>;
  canSuspend?: () => boolean;
  edit: RefObject<ReportPreferencesEdit>;
  revalidation: Revalidation;
  setRevalidation: (value: Revalidation) => void;
  setDraft: (draft: Draft) => void;
};

function currentBaseline({ session, source }: PreferencesView) {
  const current = scanSession();

  return (
    session.subject === current.subject &&
    session.generation === current.generation &&
    readReportPreferencesSyncStatus() === 'ready' &&
    readReportPreferences() === source
  );
}

function reconcileBaseline(
  result: Awaited<ReturnType<typeof checkRemotePreferenceBaseline>>,
  previous: SuspendedView,
  suspension: RefObject<ReportPreferencesSuspension>,
  edit: RefObject<ReportPreferencesEdit>,
): Revalidation {
  if (result === 'same' && currentBaseline(previous)) {
    return previous;
  }

  previous.focus?.guard.abort();

  if (result === 'unavailable' && currentBaseline(previous)) {
    return 'unavailable';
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
      return null;
    }
  }

  // The shared store still owns writes. Never offer stale values for saving after a changed baseline.
  suspension.current = result === 'changed' ? 'stale' : null;

  return suspension.current;
}

function restoreDraft({ choice, source, session }: SuspendedView, setDraft: Options['setDraft']) {
  if (choice) {
    setDraft({ source, choice, generation: session.generation });
  }
}

export function usePreferenceSuspension(
  view: PreferencesView,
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
  }: Options,
) {
  const [checkAttempt, setCheckAttempt] = useState(0);
  const committed = useRef<PreferencesView | null>(null);
  const panel = useRef<HTMLElement>(null);
  const { source, session } = view;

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

    restoreDraft(previous, setDraft);
    setRevalidation('checking');
    const controller = new AbortController();
    void checkRemotePreferenceBaseline(previous.session.subject, previous.source, controller.signal).then(
      (result) => {
        if (controller.signal.aborted || suspension.current !== previous || canSuspend?.()) {
          return;
        }

        setRevalidation(reconcileBaseline(result, previous, suspension, edit));
      },
    );

    return () => controller.abort();
  }, [
    canSuspend,
    checkAttempt,
    disabled,
    edit,
    source,
    session.generation,
    status,
    subject,
    suspension,
    setDraft,
    setRevalidation,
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
    const { focus } = revalidation;
    const focusId = focus && !focus.guard.signal.aborted ? focus.id : null;
    focus?.guard.abort();

    if (disabled || !currentBaseline(revalidation)) {
      return;
    }

    restoreDraft(revalidation, setDraft);
    const element = panel.current;

    if (focusId && element) {
      restoreFocus(element, focusId);
    }
  }, [canSuspend, disabled, revalidation, suspension, setDraft, setRevalidation]);

  useLayoutEffect(() => {
    committed.current = suspension && !locked && status === 'ready' && revalidation === null ? view : null;
  });

  useLayoutEffect(() => {
    const element = panel.current;

    return () => {
      // Capture the last committed view before the account gate removes its DOM.
      const previous = committed.current;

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

  return { panel, retryCheck: () => setCheckAttempt((attempt) => attempt + 1) };
}
