import { useState } from 'react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useSearchParams } from 'react-router-dom';
import { nextPairSearch, pairSearch, type Pair } from '@/features/scans/comparison/navigation';
import { readCompareLocation } from './readCompareLocation';

type Draft = { search: string; pair: Pair };

export function useComparePair(demo: boolean, defaultA: string, scope: readonly unknown[]) {
  const client = useQueryClient();
  const { key } = useLocation();
  const [params, setParams] = useSearchParams();
  const { committed, findingId, reassessment, valid, awaitingFollowup, invalidLink } = readCompareLocation(
    params,
    demo,
  );
  const committedSearch = pairSearch(committed);
  const shareSearch = pairSearch(committed, findingId, reassessment);
  const draftKey = [...scope, 'comparison-selection'];
  useQuery({ queryKey: draftKey, queryFn: skipToken, gcTime: Infinity });
  const [draft, setDraft] = useState<Draft | null>(() =>
    demo || invalidLink ? null : (client.getQueryData<Draft>(draftKey) ?? null),
  );
  const source = demo || invalidLink ? key : shareSearch;
  const selection =
    draft?.search === source
      ? draft.pair
      : !committed.a && !committed.b && !invalidLink
        ? { ...committed, a: defaultA }
        : committed;
  const [invalidSearch, setInvalidSearch] = useState<string | null>(null);
  const invalidA = invalidSearch === committedSearch && !selection.a;
  const invalidB = invalidSearch === committedSearch && !selection.b;
  const sameSelection = pairSearch(selection) === committedSearch;
  const select = (pair: Pair) => {
    const next = { search: source, pair };
    setDraft(next);

    if (!demo && !invalidLink) {
      client.setQueryData(draftKey, next);
    }
  };

  function submitSelection(): 'incomplete' | 'applied' | 'repeat' {
    if (!selection.a || !selection.b) {
      setInvalidSearch(committedSearch);

      return 'incomplete';
    }

    setInvalidSearch(null);

    if (sameSelection) {
      return 'repeat';
    }

    setDraft(null);

    if (!demo) {
      client.setQueryData(draftKey, null);
    }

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
