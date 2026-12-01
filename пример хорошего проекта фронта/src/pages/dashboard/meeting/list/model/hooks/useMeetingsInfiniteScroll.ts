import { useIntersectionObserver } from '@/shared/hooks';
import { isTarget } from '@/shared/utils';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface UseMeetingsInfiniteScrollParams {
  isMobile: boolean;
  meetingsCount: number;
  hasNextPage: boolean | undefined;
  isFetchingNextPage: boolean;
  onReachEnd: () => void;
}

/**
 * Управляет infinite scroll списка встреч для мобильного и десктопного режимов.
 * Принимает флаги пагинации и возвращает refs для scroll-контейнера и конца списка.
 */
export const useMeetingsInfiniteScroll = ({
  isMobile,
  meetingsCount,
  hasNextPage,
  isFetchingNextPage,
  onReachEnd,
}: UseMeetingsInfiniteScrollParams) => {
  const meetingsScrollRef = useRef<HTMLDivElement | null>(null);
  // Хранит корневой scroll-контейнер для десктопного наблюдения.
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);

  // Сохраняет текущий контейнер списка после монтирования.
  useEffect(() => {
    if (meetingsScrollRef.current && meetingsScrollRef.current !== scrollRoot) {
      setScrollRoot(meetingsScrollRef.current);
    }
  }, [scrollRoot]);

  // Оборачивает root в тип, подходящий для observer API проекта.
  const wrappedRoot = useMemo(() => (scrollRoot ? isTarget.wrap(scrollRoot) : undefined), [scrollRoot]);
  const canObserve = Boolean(hasNextPage && !isFetchingNextPage && meetingsCount >= 10 && (isMobile ? true : wrappedRoot));
  const { ref: meetingsEndRef, entries: meetingsEndEntries } = useIntersectionObserver({
    enabled: canObserve,
    root: isMobile ? undefined : wrappedRoot,
    rootMargin: '0px 0px 200px 0px',
    threshold: 0,
  });

  // Прокидывает ref для sentinel-элемента в конец списка.
  const setMeetingsEndRef = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      meetingsEndRef(node);
    }
  }, [meetingsEndRef]);

  // Запускает подгрузку, когда sentinel попадает в область видимости.
  useEffect(() => {
    if (!canObserve || !meetingsEndEntries?.some((entry) => entry.isIntersecting)) {
      return;
    }
    onReachEnd();
  }, [canObserve, meetingsEndEntries, onReachEnd]);

  // Добавляет scroll-listener для десктопного контейнера как запасной механизм подгрузки.
  useEffect(() => {
    if (isMobile || !scrollRoot) return;
    const threshold = 200;
    const onScroll = () => {
      if (!hasNextPage || isFetchingNextPage) return;
      const { scrollTop, clientHeight, scrollHeight } = scrollRoot;
      if (scrollTop + clientHeight >= scrollHeight - threshold) {
        onReachEnd();
      }
    };
    scrollRoot.addEventListener('scroll', onScroll);
    return () => scrollRoot.removeEventListener('scroll', onScroll);
  }, [hasNextPage, isFetchingNextPage, isMobile, onReachEnd, scrollRoot]);

  return { meetingsScrollRef, setMeetingsEndRef };
};
