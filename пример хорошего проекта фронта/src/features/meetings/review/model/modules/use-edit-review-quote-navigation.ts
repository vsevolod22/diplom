import type { MeetingCommentQuote } from '@/features/meetings/comments';
import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import {
  resolveQuoteNavigationRequest,
  type EditReviewQuoteNavigationRequest,
} from './edit-review-tabs-state';
import type { TabValue } from '../types/edit-review';

interface UseEditReviewQuoteNavigationParams {
  currentTab: TabValue;
  value?: TabValue;
  highlightedQuote?: MeetingCommentQuote | null;
  quoteNavigationToken?: number;
  onTabChange?: (value: TabValue) => void;
  setInternalTab: Dispatch<SetStateAction<TabValue>>;
  summaryContainerRef: RefObject<HTMLDivElement | null>;
  transcriptContainerRef: RefObject<HTMLDivElement | null>;
  todoContainerRef: RefObject<HTMLDivElement | null>;
}

export const useEditReviewQuoteNavigation = ({
  currentTab,
  value,
  highlightedQuote,
  quoteNavigationToken,
  onTabChange,
  setInternalTab,
  summaryContainerRef,
  transcriptContainerRef,
  todoContainerRef,
}: UseEditReviewQuoteNavigationParams) => {
  const navigationRequestRef = useRef<EditReviewQuoteNavigationRequest | null>(null);
  const lastNavigationTokenRef = useRef<number | null>(null);

  useEffect(() => {
    const navigationRequest = resolveQuoteNavigationRequest({
      highlightedQuote,
      quoteNavigationToken,
      lastNavigationToken: lastNavigationTokenRef.current,
    });
    if (!navigationRequest) {
      return;
    }

    lastNavigationTokenRef.current = navigationRequest.token;
    navigationRequestRef.current = navigationRequest;
    if (currentTab !== navigationRequest.tab) {
      if (!value) {
        setInternalTab(navigationRequest.tab);
      }
      onTabChange?.(navigationRequest.tab);
    }
  }, [currentTab, highlightedQuote, onTabChange, quoteNavigationToken, setInternalTab, value]);

  useEffect(() => {
    const request = navigationRequestRef.current;
    if (!request || request.tab !== currentTab) {
      return;
    }

    const container =
      request.tab === 'summary'
        ? summaryContainerRef.current
        : request.tab === 'transcript'
          ? transcriptContainerRef.current
          : todoContainerRef.current;

    if (!container) {
      return;
    }

    let target: Element | null = null;
    if (request.blockId) {
      const escapedId =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(request.blockId)
          : request.blockId.replace(/"/g, '\\"');
      try {
        target =
          request.tab === 'summary'
            ? (container.querySelector(`[data-node-type="blockContainer"][data-id="${escapedId}"]`) ??
              container.querySelector(`[data-id="${escapedId}"]`) ??
              container.querySelector(`#${escapedId}`))
            : container.querySelector(`[data-quote-block-id="${escapedId}"]`);
      } catch {
        target = null;
      }
    }

    const element = (target as HTMLElement | null) ?? container;
    if (typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    navigationRequestRef.current = null;
  }, [currentTab, summaryContainerRef, transcriptContainerRef, todoContainerRef]);
};
