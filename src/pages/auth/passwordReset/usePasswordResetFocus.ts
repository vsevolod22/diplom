import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { PasswordResetFields } from './usePasswordResetDraft';

export function usePasswordResetFocus(
  submitFocus: RefObject<HTMLElement | null>,
  { firstField, confirmationField, fieldError }: PasswordResetFields,
  {
    accepted,
    busy,
    finished,
    needsResetLink,
    ready,
  }: {
    accepted: boolean;
    busy: boolean;
    finished: boolean;
    needsResetLink: boolean;
    ready: boolean;
  },
) {
  const requestNewLink = useRef<HTMLAnchorElement>(null);
  const signInLink = useRef<HTMLAnchorElement>(null);
  const receipt = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    if (!fieldError) {
      return;
    }

    const field = fieldError.field === 'confirmation' ? confirmationField : firstField;
    field.current?.focus();
  }, [fieldError, firstField, confirmationField]);

  useLayoutEffect(() => {
    const trigger = submitFocus.current;

    if (!trigger) {
      return;
    }

    if (!busy) {
      submitFocus.current = null;

      // Only hand off when the control has gone away or become unavailable, and focus has not moved.
      if (document.activeElement !== trigger && document.activeElement !== document.body) {
        return;
      }

      const target = accepted
        ? receipt.current
        : needsResetLink
          ? requestNewLink.current
          : finished || !ready
            ? signInLink.current
            : null;
      target?.focus();

      return;
    }

    const release = () => {
      submitFocus.current = null;
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== trigger) {
        release();
      }
    };
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('pointerdown', release, true);
    window.addEventListener('blur', release);

    return () => {
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('pointerdown', release, true);
      window.removeEventListener('blur', release);
    };
  }, [accepted, busy, finished, needsResetLink, ready, submitFocus]);

  function capture(form: HTMLFormElement, confirmed: boolean) {
    const active = document.activeElement;
    submitFocus.current = confirmed
      ? form.querySelector<HTMLButtonElement>('button[type="submit"]')
      : active instanceof HTMLElement && form.contains(active)
        ? active
        : null;
  }

  return { requestNewLink, signInLink, receipt, capture };
}
