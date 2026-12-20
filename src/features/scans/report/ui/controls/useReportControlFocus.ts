import { useLayoutEffect, useRef } from 'react';

export function useReportControlFocus(disabled: boolean, queryKey: string) {
  const fieldset = useRef<HTMLFieldSetElement>(null);
  const disabledFocus = useRef<{ target: HTMLElement; queryKey: string | null } | null>(null);

  useLayoutEffect(() => {
    const cancel = () => {
      disabledFocus.current = null;
    };
    const node = fieldset.current;
    // React suppresses synthetic focus events during its disabled-property commit.
    const onDisabledBlur = (event: FocusEvent) => {
      const target = event.target;
      disabledFocus.current =
        node?.disabled &&
        event.relatedTarget === null &&
        document.activeElement === document.body &&
        target instanceof HTMLElement &&
        target.matches('input:disabled, select:disabled, button:disabled')
          ? { target, queryKey: null }
          : null;
    };
    node?.addEventListener('focusout', onDisabledBlur, true);
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    window.addEventListener('blur', cancel);

    return () => {
      cancel();
      node?.removeEventListener('focusout', onDisabledBlur, true);
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  useLayoutEffect(() => {
    const lost = disabledFocus.current;

    if (!lost) {
      return;
    }

    if (lost.queryKey === null && disabled) {
      lost.queryKey = queryKey;
    }

    if (lost.queryKey !== queryKey) {
      disabledFocus.current = null;

      return;
    }

    if (disabled) {
      return;
    }

    disabledFocus.current = null;
    const { target } = lost;

    if (
      document.activeElement === document.body &&
      document.hasFocus() &&
      target.isConnected &&
      fieldset.current?.contains(target) &&
      !target.matches(':disabled') &&
      !target.closest('[hidden], [inert], [aria-hidden="true"]') &&
      target.getClientRects().length > 0
    ) {
      target.focus({ preventScroll: true });
    }
  }, [disabled, queryKey]);

  return fieldset;
}
