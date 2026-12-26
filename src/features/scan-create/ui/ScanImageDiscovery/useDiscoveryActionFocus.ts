import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';

type ButtonRef = RefObject<HTMLButtonElement | null>;

export function useDiscoveryActionFocus(
  pickerInput: ScanImageDiscoveryProps['pickerInput'],
  disabled: boolean,
) {
  const status = useRef<HTMLParagraphElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const searchFocusTarget = useCallback(
    () => (status.current?.textContent?.trim() ? status.current : pickerInput.current),
    [pickerInput],
  );
  const attach = useCallback(
    (button: HTMLButtonElement | null, buttonRef: ButtonRef, alternate: ButtonRef) => {
      buttonRef.current = button;

      if (!button) {
        return;
      }

      const onRemoval = trackRemoval(button, () => alternate.current ?? searchFocusTarget());

      return () => {
        buttonRef.current = null;
        onRemoval?.();
      };
    },
    [searchFocusTarget, trackRemoval],
  );
  const moreRef = useCallback((button: HTMLButtonElement | null) => attach(button, more, restart), [attach]);
  const restartRef = useCallback(
    (button: HTMLButtonElement | null) => attach(button, restart, more),
    [attach],
  );

  useLayoutEffect(() => {
    restoreFocus(!disabled);
  });

  return { status, moreRef, restartRef };
}
