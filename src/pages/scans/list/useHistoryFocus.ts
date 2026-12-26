import { useCallback, useLayoutEffect, useRef } from 'react';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';

export function useHistoryFocus(canRead: boolean) {
  const heading = useRef<HTMLHeadingElement>(null);
  const reload = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const rowRef = useCallback(
    (row: HTMLLIElement | null) => trackRemoval(row, () => heading.current),
    [trackRemoval],
  );
  const paginationActionRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => reload.current ?? heading.current),
    [trackRemoval],
  );

  useLayoutEffect(() => {
    restoreFocus(canRead);
  });

  return { heading, reload, rowRef, paginationActionRef };
}
