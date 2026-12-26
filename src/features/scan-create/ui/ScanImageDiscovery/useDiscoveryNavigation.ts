import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import type { Option } from './discoveryOptions';

export const listId = 'image-search-options';
export const optionId = (index: number) => `${listId}-${index}`;

type Navigation = {
  open: boolean;
  expanded: boolean;
  disabled: boolean;
  highlight: string | null;
  options: Option[];
  enterOption: Option | null;
  choose: (option: Option) => void;
  close: () => void;
  setOpen: (open: boolean) => void;
  setHighlight: (id: string) => void;
};

export function useDiscoveryNavigation({
  open,
  expanded,
  disabled,
  highlight,
  options,
  enterOption,
  choose,
  close,
  setOpen,
  setHighlight,
}: Navigation) {
  const list = useRef<HTMLUListElement>(null);
  const activeIndex = expanded ? options.findIndex((option) => option.id === highlight) : -1;

  useLayoutEffect(() => {
    const box = list.current;
    const option = box?.children[activeIndex];

    if (!box || !option) {
      return;
    }

    option.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }, [activeIndex, highlight]);

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'Enter') {
      // This field is a search, never a shortcut to submit the outer form.
      event.preventDefault();

      if (event.repeat) {
        return;
      }

      if (activeIndex >= 0) {
        choose(options[activeIndex]);
      } else if (open && enterOption) {
        choose(enterOption);
      }

      return;
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();

      return;
    }

    if (
      (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
      disabled ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    if (!options.length) {
      return;
    }

    event.preventDefault();
    setOpen(true);
    const last = options.length - 1;
    const next =
      event.key === 'ArrowDown'
        ? activeIndex === last
          ? 0
          : activeIndex + 1
        : activeIndex <= 0
          ? last
          : activeIndex - 1;
    setHighlight(options[next].id);
  }

  return { list, expanded, activeIndex, handleKey };
}
