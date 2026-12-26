import { useRef, useCallback } from 'react';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';

export function useLunaFocus() {
  const explanationHeading = useRef<HTMLHeadingElement>(null);
  const deliveryStatus = useRef<HTMLParagraphElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();

  const readTarget = useCallback(
    () => explanationHeading.current ?? submitButton.current ?? deliveryStatus.current,
    [],
  );
  const trackSubmit = useCallback(
    (button: HTMLButtonElement | null) => {
      submitButton.current = button;

      if (!button) {
        return;
      }

      const onRemoval = trackRemoval(button, () => explanationHeading.current ?? deliveryStatus.current);

      return () => {
        submitButton.current = null;
        onRemoval?.();
      };
    },
    [trackRemoval],
  );

  const trackReadAction = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, readTarget),
    [trackRemoval, readTarget],
  );

  return { explanationHeading, deliveryStatus, restoreFocus, trackSubmit, trackReadAction, readTarget };
}
