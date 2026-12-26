import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { AccountSecurityAction } from './securityValidation';

export type SecurityFocusOptions = {
  openSection: AccountSecurityAction | null;
  onSectionChange: (section: AccountSecurityAction | null) => void;
  onSuspendFocus: (focused: HTMLElement, scroll?: number) => void;
  onResumeFocus: (root: HTMLElement) => 'cancel' | 'confirm' | undefined;
};

export function useSecurityFocus({
  openSection,
  onSectionChange,
  onSuspendFocus,
  onResumeFocus,
}: SecurityFocusOptions) {
  const root = useRef<HTMLDivElement>(null);
  const passwordForm = useRef<HTMLFormElement>(null);
  const opened = useRef<HTMLElement | null>(null);
  const dialogScroll = useRef(0);
  const [confirmForm, setConfirmForm] = useState<HTMLFormElement | null>(null);
  const [resumeConfirm, setResumeConfirm] = useState(false);

  function toggle(action: AccountSecurityAction, event: MouseEvent<HTMLElement>) {
    event.preventDefault();
    opened.current = event.currentTarget;
    onSectionChange(openSection === action ? null : action);
  }

  const openDialog = useCallback((form: HTMLFormElement, focusConfirm = false) => {
    dialogScroll.current = window.scrollY;
    setResumeConfirm(focusConfirm);
    setConfirmForm(form);
  }, []);

  useLayoutEffect(() => {
    const summary = opened.current;
    opened.current = null;

    if (!summary || !openSection) {
      return;
    }

    const first = summary.nextElementSibling?.querySelector('input');

    if (
      summary.getBoundingClientRect().top < 0 ||
      (first && first.getBoundingClientRect().bottom > window.innerHeight)
    ) {
      summary.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
  }, [openSection]);

  useLayoutEffect(() => {
    const element = root.current;

    if (!element) {
      return;
    }

    const button = onResumeFocus(element);

    if (button && passwordForm.current) {
      openDialog(passwordForm.current, button === 'confirm');
    }

    return () => {
      const focused = document.activeElement;

      if (!(focused instanceof HTMLElement)) {
        return;
      }

      if (element.contains(focused)) {
        onSuspendFocus(focused);
      } else if (focused.closest('.auth-password-dialog')) {
        // The overview above this form may have been removed already, collapsing the page.
        onSuspendFocus(focused, dialogScroll.current);
      }
    };
  }, [onResumeFocus, onSuspendFocus, openDialog]);

  return {
    root,
    passwordForm,
    toggle,
    confirmForm,
    resumeConfirm,
    openDialog,
    closeDialog: () => setConfirmForm(null),
  };
}
