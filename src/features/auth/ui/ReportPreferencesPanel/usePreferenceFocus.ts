import { useLayoutEffect, useRef } from 'react';
import type { ReportPreferencesSyncStatus } from '@/shared/api/preferences/reportPreferences';

type FocusHandoff = { action: 'save' | 'retry'; generation: number; element: HTMLElement };
type Options = {
  active: boolean;
  disabled: boolean;
  visible: boolean;
  generation: number;
  status: ReportPreferencesSyncStatus;
  missingConfirmation: boolean;
};

function ownsFocus(panel: HTMLElement, target: HTMLElement) {
  const outer = panel.parentElement;

  return panel.contains(target) || (outer?.tagName === 'DETAILS' && outer.firstElementChild === target);
}

export function suspendFocus(panel: HTMLElement) {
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

export function restoreFocus(panel: HTMLElement, id: string) {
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

export function usePreferenceFocus({
  active,
  disabled,
  visible,
  generation,
  status,
  missingConfirmation,
}: Options) {
  const focusHandoff = useRef<FocusHandoff | null>(null);
  const loadNotice = useRef<HTMLParagraphElement>(null);
  const saveNotice = useRef<HTMLParagraphElement>(null);
  const languageField = useRef<HTMLSelectElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);

  function ownFocus(action: FocusHandoff['action'], element: HTMLElement | null) {
    focusHandoff.current =
      element && element.ownerDocument.activeElement === element ? { action, generation, element } : null;
  }

  function releaseFocus() {
    focusHandoff.current = null;
  }

  useLayoutEffect(() => {
    const handoff = focusHandoff.current;

    if (!handoff || !visible) {
      return;
    }

    if (!active || disabled || handoff.generation !== generation) {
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
  }, [active, disabled, generation, status, visible, missingConfirmation]);

  return { loadNotice, saveNotice, languageField, saveButton, ownFocus, releaseFocus };
}
