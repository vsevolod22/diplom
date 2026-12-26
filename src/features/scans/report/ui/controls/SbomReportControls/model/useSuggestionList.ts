import { useEffect, useLayoutEffect, useRef, type FocusEvent } from 'react';
import type { SbomComponent } from './packageSearch';

const finishEvents = ['click', 'pointercancel', 'keydown'] as const;

type Options = {
  open: boolean;
  expanded: boolean;
  activeIndex: number;
  highlighted: SbomComponent | null;
  name: string;
  closeSuggestions: () => void;
};

export function useSuggestionList({
  open,
  expanded,
  activeIndex,
  highlighted,
  name,
  closeSuggestions,
}: Options) {
  const listRef = useRef<HTMLUListElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const outsidePress = useRef(false);

  useLayoutEffect(() => {
    const list = listRef.current;

    if (!list || !expanded) {
      return;
    }

    const option = list.children[activeIndex];

    if (!option) {
      list.scrollTop = 0;

      return;
    }

    const viewportTop = list.getBoundingClientRect().top + list.clientTop;
    const row = option.getBoundingClientRect();

    if (row.top < viewportTop) {
      list.scrollTop += row.top - viewportTop;
    } else if (row.bottom > viewportTop + list.clientHeight) {
      list.scrollTop += row.bottom - viewportTop - list.clientHeight;
    }
  }, [activeIndex, highlighted, name, expanded]);

  // Collapsing the inline results on pointer blur moves the pager before mouseup.
  // Wait for the click target to be fixed, including a tap's synthesized click.
  useEffect(() => {
    if (!open) {
      return;
    }

    const start = (event: PointerEvent) => {
      outsidePress.current =
        event.button === 0 && !formRef.current?.contains(event.target instanceof Node ? event.target : null);
    };
    const finish = () => {
      if (outsidePress.current) {
        closeSuggestions();
      }

      outsidePress.current = false;
    };
    document.addEventListener('pointerdown', start, true);
    for (const type of finishEvents) {
      document.addEventListener(type, finish, true);
    }

    return () => {
      outsidePress.current = false;
      document.removeEventListener('pointerdown', start, true);
      for (const type of finishEvents) {
        document.removeEventListener(type, finish, true);
      }
    };
  }, [open, closeSuggestions]);

  function handleBlur(event: FocusEvent<HTMLFormElement>) {
    // Keep the in-flow list in place while focus moves to Search or Reset.
    if (!outsidePress.current && !event.currentTarget.contains(event.relatedTarget)) {
      closeSuggestions();
    }
  }

  return { listRef, formRef, handleBlur };
}
