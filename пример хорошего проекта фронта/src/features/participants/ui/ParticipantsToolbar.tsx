import { Combobox, ComboboxAnchor, ComboboxInput, ComboboxLabel, ComboboxTrigger } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { ChevronDown, LoaderCircle, SearchIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  selectParticipantsCurrentUserId,
  selectParticipantsIsAdding,
  selectParticipantsToolbarHasPrefetchError,
  selectParticipantsToolbarIsOpen,
  selectParticipantsToolbarIsPrefetching,
  selectParticipantsToolbarQuery,
} from '../model/store/selectors';
import { useParticipantsManagerStore } from '../model/store/store';
import {
  buildPreparedParticipantsToolbarSuggestions,
  filterParticipantsToolbarSuggestions,
  resolveParticipantsToolbarCandidate,
  shouldShowParticipantsToolbarEmptyState,
} from '../model/utils/participants-toolbar';
import type { ParticipantSuggestion } from '../model/types';
import type { ParticipantsToolbarProps } from '../model/participants-toolbar.types';
import { ParticipantsToolbarSuggestions } from './ParticipantsToolbarSuggestions';

/**
 * Панель поиска участников с комбобоксом подсказок и аватарами.
 * @param onSearch Функция загрузки полного списка подсказок (вызывается один раз с пустой строкой).
 * @param onAddParticipant Колбэк добавления участника из подсказки во внешний список.
 * @param placeholder Плейсхолдер поля ввода.
 */
export const ParticipantsToolbar = ({
  onSearch,
  onAddParticipant,
  placeholder,
  selectedParticipantIds = [],
}: ParticipantsToolbarProps) => {
  const { t } = useTranslation('participants');
  const [allSuggestions, setAllSuggestions] = useState<ParticipantSuggestion[]>([]);
  const query = useParticipantsManagerStore(selectParticipantsToolbarQuery);
  const isOpen = useParticipantsManagerStore(selectParticipantsToolbarIsOpen);
  const isPrefetching = useParticipantsManagerStore(selectParticipantsToolbarIsPrefetching);
  const hasPrefetchError = useParticipantsManagerStore(selectParticipantsToolbarHasPrefetchError);
  const currentUserId = useParticipantsManagerStore(selectParticipantsCurrentUserId);
  const isAdding = useParticipantsManagerStore(selectParticipantsIsAdding);
  const setToolbarQuery = useParticipantsManagerStore((state) => state.setToolbarQuery);
  const setToolbarOpen = useParticipantsManagerStore((state) => state.setToolbarOpen);
  const setToolbarQueryAndOpen = useParticipantsManagerStore((state) => state.setToolbarQueryAndOpen);
  const startPrefetch = useParticipantsManagerStore((state) => state.startPrefetch);
  const finishPrefetch = useParticipantsManagerStore((state) => state.finishPrefetch);
  const trimmedQuery = query.trim();
  const isSelectingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    startPrefetch();
    const prefetch = async () => {
      try {
        const result = await onSearch('');
        if (!cancelled) {
          setAllSuggestions(result ?? []);
        }
        finishPrefetch(false);
      } catch {
        if (!cancelled) {
          setAllSuggestions([]);
        }
        finishPrefetch(true);
      }
    };

    void prefetch();

    return () => {
      cancelled = true;
    };
  }, [finishPrefetch, onSearch, startPrefetch]);

  const handleInputValueChange = useCallback((nextValue: string) => {
    if (isSelectingRef.current) {
      isSelectingRef.current = false;
      setToolbarQuery(nextValue);
      return;
    }

    setToolbarQueryAndOpen(nextValue, true);
  }, [setToolbarQuery, setToolbarQueryAndOpen]);

  const handleInputPointerDown = useCallback(() => {
    setToolbarOpen(true);
  }, [setToolbarOpen]);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    setToolbarOpen(nextOpen);
  }, [setToolbarOpen]);

  const filteredSuggestions = useMemo(() => {
    return filterParticipantsToolbarSuggestions({
      suggestions: allSuggestions,
      query: trimmedQuery,
      selectedParticipantIds,
      currentUserId,
    });
  }, [allSuggestions, currentUserId, selectedParticipantIds, trimmedQuery]);

  const handleValueChange = useCallback(
    async (nextValue: string) => {
      const candidate = resolveParticipantsToolbarCandidate({
        candidateId: nextValue,
        filteredSuggestions,
        allSuggestions,
      });

      isSelectingRef.current = true;

      // очищаем инпут и закрываем поповер
      setToolbarQueryAndOpen('', false);

      try {
        if (candidate) {
          await onAddParticipant(candidate);
        }
      } finally {
        isSelectingRef.current = false;
      }
    },
    [allSuggestions, filteredSuggestions, onAddParticipant, setToolbarQueryAndOpen],
  );

  const preparedSuggestions = useMemo(() => {
    return buildPreparedParticipantsToolbarSuggestions({
      suggestions: filteredSuggestions,
      fallbackName: t('fallback_name'),
    });
  }, [filteredSuggestions, t]);

  const showEmptyState = shouldShowParticipantsToolbarEmptyState({
    isOpen,
    isPrefetching,
    suggestionsLength: preparedSuggestions.length,
  });
  const emptyMessage = hasPrefetchError
    ? t('toolbar.load_failed', { defaultValue: 'Не удалось загрузить участников' })
    : t('toolbar.empty');
  const resolvedPlaceholder = isAdding
    ? t('toolbar.adding_participant', { defaultValue: 'Добавляем участника' })
    : (placeholder ?? t('search_placeholder'));

  return (
    <div className="flex flex-col gap-1.5">
      <Combobox
        value=""
        inputValue={query}
        onInputValueChange={handleInputValueChange}
        open={isOpen}
        onValueChange={handleValueChange}
        onOpenChange={handleOpenChange}
        manualFiltering
      >
        <ComboboxLabel className="sr-only">{t('toolbar.label')}</ComboboxLabel>
        <ComboboxAnchor
          className={cn(
            'h-9 rounded-lg border border-fill-quaternary bg-fill-secondary px-2 py-1.5 text-text-quaternary transition-colors duration-200',
            isOpen && 'rounded-b-none border-b-transparent',
            isAdding && 'bg-fill-secondary/80',
          )}
        >
          <div className="flex w-full items-center gap-2">
            <SearchIcon className={cn('size-5 text-text-secondary', isAdding && 'text-text-secondary/70')} />
            <ComboboxInput
              placeholder={resolvedPlaceholder}
              className="flex-1 border-none bg-transparent px-0 font-semibold text-base text-text-quaternary placeholder:text-text-secondary focus-visible:ring-0"
              onPointerDown={handleInputPointerDown}
              disabled={isAdding}
            />
            <ComboboxTrigger
              className="size-7 shrink-0 border-none text-text-tertiary hover:text-text-quaternary"
              aria-label={t('toolbar.open_suggestions')}
              disabled={isAdding}
            >
              <ChevronDown className="hidden" />
            </ComboboxTrigger>
            {isAdding ? <LoaderCircle className="size-5 mr-1 animate-spin text-text-secondary" /> : null}
          </div>
        </ComboboxAnchor>
        <ParticipantsToolbarSuggestions
          isOpen={isOpen}
          suggestions={preparedSuggestions}
          showEmptyState={showEmptyState}
          emptyMessage={emptyMessage}
          onSuggestionSelect={(suggestionId) => {
            void handleValueChange(suggestionId);
          }}
        />
      </Combobox>
    </div>
  );
};
