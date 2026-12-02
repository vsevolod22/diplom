import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { nextPairSearch, pairSearch } from '@/features/scans/comparison/navigation';
import { readCompareLocation } from './readCompareLocation';

export function useComparePair(demo: boolean) {
  const [params, setParams] = useSearchParams();
  const { committed, findingId, reassessment, valid, awaitingFollowup, invalidLink } = readCompareLocation(
    params,
    demo,
  );
  const committedSearch = pairSearch(committed);
  const shareSearch = pairSearch(committed, findingId, reassessment);
  const [draft, setDraft] = useState({ search: committedSearch, pair: committed });
  const selection = draft.search === committedSearch ? draft.pair : committed;
  const [invalidSearch, setInvalidSearch] = useState<string | null>(null);
  const invalidA = invalidSearch === committedSearch && !selection.a;
  const invalidB = invalidSearch === committedSearch && !selection.b;
  const sameSelection = pairSearch(selection) === committedSearch;
  const select = (pair: typeof committed) => setDraft({ search: committedSearch, pair });

  function submitSelection(): 'incomplete' | 'applied' | 'repeat' {
    if (!selection.a || !selection.b) {
      setInvalidSearch(committedSearch);
      return 'incomplete';
    }
    setInvalidSearch(null);
    if (sameSelection) return 'repeat';

    select(committed);
    setParams(nextPairSearch(selection, committed, findingId, reassessment));
    return 'applied';
  }

  return {
    committed,
    findingId,
    reassessment,
    valid,
    awaitingFollowup,
    invalidLink,
    committedSearch,
    shareSearch,
    selection,
    select,
    sameSelection,
    invalidA,
    invalidB,
    submitSelection,
  };
}
