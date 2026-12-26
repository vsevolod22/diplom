import { useCallback, useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  matchingPackages,
  REPORT_NAME_PATTERN,
  suggestionAction,
  type SbomComponent,
  type SbomControlsProps,
} from './packageSearch';
import { useSuggestionList } from './useSuggestionList';

export function usePackageSearch({ query, disabled, currentPage, onChange }: SbomControlsProps) {
  const [name, setName] = useState(query.name ?? '');
  const [nameError, setNameError] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<SbomComponent | null>(null);
  const [selected, setSelected] = useState<SbomComponent | null>(null);
  const nameId = useId();
  const listId = `${nameId}-suggestions`;

  const suggestions = !disabled && currentPage ? matchingPackages(currentPage, name) : [];
  const expanded = open && suggestions.length > 0;
  const activeIndex = expanded && highlighted ? suggestions.indexOf(highlighted) : -1;
  const localSelection = selected && currentPage?.includes(selected) ? selected : null;

  const closeSuggestions = useCallback(() => {
    setOpen(false);
    setHighlighted(null);
  }, []);

  const { listRef, formRef, handleBlur } = useSuggestionList({
    open,
    expanded,
    activeIndex,
    highlighted,
    name,
    closeSuggestions,
  });

  function updateDraft(value: string, selection: SbomComponent | null = null) {
    setName(value);
    setNameError(false);
    setSelected(selection);
  }

  function choose(item: SbomComponent) {
    if (disabled) {
      return;
    }

    updateDraft(item.name, item);
    closeSuggestions();
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled) {
      return;
    }

    const action = suggestionAction(event, open, activeIndex);

    if (!action) {
      return;
    }

    event.preventDefault();

    if (action === 'dismiss') {
      event.stopPropagation();
      closeSuggestions();

      return;
    }

    if (action === 'choose') {
      choose(suggestions[activeIndex]);

      return;
    }

    setOpen(true);

    if (!suggestions.length) {
      return;
    }

    if (action === 'ArrowDown') {
      setHighlighted(suggestions[(activeIndex + 1) % suggestions.length]);
    } else {
      setHighlighted(suggestions[activeIndex <= 0 ? suggestions.length - 1 : activeIndex - 1]);
    }
  }

  function edit(value: string) {
    updateDraft(value);
    setHighlighted(null);
    setOpen(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (disabled) {
      return;
    }

    closeSuggestions();

    if (name && !REPORT_NAME_PATTERN.test(name)) {
      setNameError(true);

      return;
    }

    setNameError(false);
    setSelected(null);
    onChange({ ...query, name: name || null });
  }

  function reset() {
    updateDraft('');
    closeSuggestions();

    if (query.name) {
      onChange({ ...query, name: null });
    }
  }

  return {
    formRef,
    handleBlur,
    submit,
    reset,
    name,
    nameError,
    nameId,
    edit,
    onFocus: () => setOpen(!query.name || name !== query.name),
    onClick: () => setOpen(true),
    handleSearchKey,
    list: { open, expanded, activeIndex, suggestions, listRef, listId, choose },
    emptyMessage:
      open && !disabled && !expanded
        ? currentPage
          ? 'На текущей странице нет совпадений.'
          : 'Нет загруженной страницы для подсказок.'
        : null,
    localSelection,
  };
}

export type PackageSearchState = ReturnType<typeof usePackageSearch>;
