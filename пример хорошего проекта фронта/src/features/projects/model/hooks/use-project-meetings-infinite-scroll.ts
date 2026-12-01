import { useIntersectionObserver } from '@/shared/hooks';
import { isTarget } from '@/shared/utils';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface UseProjectMeetingsInfiniteScrollParams {
  isMobile: boolean;
  meetingsCount: number;
  hasNextMeetingsPage: boolean | undefined;
  isFetchingNextMeetingsPage: boolean;
  fetchNextMeetingsPage: () => Promise<unknown>;
}

/**
 * Управляет бесконечной подгрузкой встреч на странице проекта.
 */
export const useProjectMeetingsInfiniteScroll = ({
  isMobile,
  meetingsCount,
  hasNextMeetingsPage,
  isFetchingNextMeetingsPage,
  fetchNextMeetingsPage,
}: UseProjectMeetingsInfiniteScrollParams) => {
  const meetingsScrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (meetingsScrollRef.current && meetingsScrollRef.current !== scrollRoot) {
      setScrollRoot(meetingsScrollRef.current);
    }
  }, [scrollRoot]);

  const handleMeetingsEndReached = useCallback(() => {
    if (!hasNextMeetingsPage || isFetchingNextMeetingsPage) {
      return;
    }

    void fetchNextMeetingsPage();
  }, [fetchNextMeetingsPage, hasNextMeetingsPage, isFetchingNextMeetingsPage]);

  const wrappedRoot = useMemo(() => (scrollRoot ? isTarget.wrap(scrollRoot) : undefined), [scrollRoot]);
  const canObserve = Boolean(
    hasNextMeetingsPage && !isFetchingNextMeetingsPage && meetingsCount >= 10 && (isMobile ? true : wrappedRoot),
  );
  const { ref: meetingsEndRef, entries: meetingsEndEntries } = useIntersectionObserver({
    enabled: canObserve,
    root: isMobile ? undefined : wrappedRoot,
    rootMargin: '0px 0px 200px 0px',
    threshold: 0,
  });

  const setMeetingsEndRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (node) {
        meetingsEndRef(node);
      }
    },
    [meetingsEndRef],
  );

  useEffect(() => {
    if (!canObserve || !meetingsEndEntries?.some((entry) => entry.isIntersecting)) {
      return;
    }

    handleMeetingsEndReached();
  }, [canObserve, handleMeetingsEndReached, meetingsEndEntries]);

  useEffect(() => {
    if (isMobile || !scrollRoot) {
      return;
    }

    const threshold = 200;
    const onScroll = () => {
      if (!hasNextMeetingsPage || isFetchingNextMeetingsPage) {
        return;
      }

      const { scrollTop, clientHeight, scrollHeight } = scrollRoot;
      if (scrollTop + clientHeight >= scrollHeight - threshold) {
        handleMeetingsEndReached();
      }
    };

    scrollRoot.addEventListener('scroll', onScroll);
    return () => scrollRoot.removeEventListener('scroll', onScroll);
  }, [handleMeetingsEndReached, hasNextMeetingsPage, isFetchingNextMeetingsPage, isMobile, scrollRoot]);

  return { meetingsScrollRef, setMeetingsEndRef };
};
