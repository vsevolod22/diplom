import { useMemo } from 'react';
import { skipToken, useQuery } from '@tanstack/react-query';
import type { Location } from 'react-router-dom';
import { pairSearch } from '@/features/scans/comparison/navigation';
import type { useComparePair } from '../useComparePair';

type AppliedPair = Pick<
  ReturnType<typeof useComparePair>,
  'committed' | 'valid' | 'shareSearch' | 'findingId' | 'reassessment'
>;

// Only the applied URL identifies the results. The draft can already point at a different pair.
export function useCommittedComparison(
  scope: readonly unknown[],
  { key, hash }: Pick<Location, 'key' | 'hash'>,
  { committed, valid, shareSearch, findingId, reassessment }: AppliedPair,
) {
  const visit = useMemo(
    () => [...scope, 'comparison-visit', key, hash, shareSearch],
    [scope, key, hash, shareSearch],
  );
  // Start cache expiry only once the user leaves this comparison.
  useQuery({ queryKey: visit, queryFn: skipToken });

  return {
    committed,
    valid,
    shareSearch,
    visit,
    followupId: reassessment ? undefined : findingId,
    reassessment: {
      active: reassessment,
      toggleTo: `?${pairSearch(committed, findingId, !reassessment)}`,
    },
  };
}
