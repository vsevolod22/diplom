import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { focusScanCreateStep } from '../focusScanCreateStep';
import { discoveryRepositories } from '../scanCreateSchema';
import { useImageDiscoveryPages } from './useImageDiscoveryPages';
import type { ScanImageDiscoveryProps } from './viewTypes';

type ImageDiscoveryOptions = {
  demo: boolean;
  subject: string | null;
  epoch: number;
  sessionIdentity: string;
  busy: boolean;
  isSubmitting: () => boolean;
  onOwnerChange: (resetDiscoveryInputs: (search?: string) => void) => void;
  onChangeQuery: (navigateStep: boolean) => void;
};

type ImageDiscoveryView = Omit<ScanImageDiscoveryProps, 'demo' | 'busy' | 'imageReference' | 'selectTarget'>;

export function useImageDiscovery({
  busy,
  isSubmitting,
  onOwnerChange,
  onChangeQuery,
  ...owner
}: ImageDiscoveryOptions): ImageDiscoveryView {
  const [search, setSearch] = useState('');
  const [repository, setRepository] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const [returnRepository, setReturnRepository] = useState<string | null>(null);
  const pickerInput = useRef<HTMLInputElement>(null);
  const focusPicker = useRef(false);
  const resetOwner = useCallback(() => {
    setReturnRepository(null);
    onOwnerChange((initialSearch = '') => {
      setRepository(null);
      setTagFilter('');
      setSearch(initialSearch);
    });
  }, [onOwnerChange]);

  const pages = useImageDiscoveryPages({ ...owner, search, repository, tagFilter, resetOwner });
  useLayoutEffect(() => {
    if (focusPicker.current) {
      focusPicker.current = false;
      focusScanCreateStep(pickerInput.current);
    }
  }, [repository]);

  function changeDiscovery(nextRepository: string | null, nextQuery: string, navigateStep = false) {
    if (busy || isSubmitting()) {
      return;
    }

    // Editing a picked tag back to the original filter still invalidates the pick.
    onChangeQuery(navigateStep);

    if (!navigateStep && nextRepository === repository && nextQuery === (repository ? tagFilter : search)) {
      return;
    }

    if (navigateStep && nextRepository && !repository) {
      pages.rememberRepositories();
    }

    setReturnRepository(navigateStep && !nextRepository && pages.hasParent() ? repository : null);
    pages.clearSearch();
    setRepository(nextRepository);

    if (nextRepository === null) {
      setSearch(nextQuery);
    } else {
      setTagFilter(nextQuery);
    }

    if (navigateStep) {
      focusPicker.current = true;
    }
  }

  const { suggestions, searchState, pageState, nextCursor, retainedResults } = pages.results;

  return {
    repository,
    search,
    tagFilter,
    returnRepository,
    pickerInput,
    suggestions,
    repositories: discoveryRepositories(suggestions),
    searchState,
    pageState,
    nextCursor,
    retainedResults,
    changeDiscovery,
    onMore: pages.onMore,
    onRestart: pages.onRestart,
  };
}
