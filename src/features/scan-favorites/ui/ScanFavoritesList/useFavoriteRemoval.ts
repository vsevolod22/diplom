import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { ScanFavorite } from '../../scanFavorites';

export function useFavoriteRemoval(count: number, remove: (favorite: ScanFavorite) => void) {
  const [emptyVisible, setEmptyVisible] = useState(false);
  const emptyRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const pendingFocus = useRef<number | null>(null);

  if (count > 0 && emptyVisible) {
    setEmptyVisible(false);
  }

  useLayoutEffect(() => {
    const index = pendingFocus.current;
    pendingFocus.current = null;

    if (index === null) {
      return;
    }

    if (count > 0) {
      const nextIndex = Math.min(index, count - 1);
      linkRefs.current[nextIndex]?.focus();
    } else {
      emptyRef.current?.focus();
    }
  });

  function linkRef(index: number) {
    return (node: HTMLAnchorElement | null) => {
      linkRefs.current[index] = node;
    };
  }

  function handleRemove(event: MouseEvent<HTMLButtonElement>, favorite: ScanFavorite, index: number) {
    event.preventDefault();
    event.stopPropagation();

    // Keep keyboard focus in the list when the pressed button is about to disappear.
    if (event.currentTarget.contains(event.currentTarget.ownerDocument.activeElement)) {
      pendingFocus.current = index;
    }

    if (count === 1) {
      setEmptyVisible(true);
    }

    remove(favorite);
  }

  return { emptyVisible, emptyRef, linkRef, handleRemove };
}
