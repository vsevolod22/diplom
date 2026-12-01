import { useCallback, useEffect, useState } from 'react';
import type { PointerEvent, RefObject } from 'react';
import type { SelectionQuotePayload, TabValue } from '../types/edit-review';

interface UseEditReviewSelectionParams {
  summaryContainerRef: RefObject<HTMLDivElement | null>;
  transcriptContainerRef: RefObject<HTMLDivElement | null>;
  todoContainerRef: RefObject<HTMLDivElement | null>;
  popoverRef: RefObject<HTMLDivElement | null>;
  onClearHighlight?: () => void;
}

const resolveBlockId = (node: Node | null): string | null => {
  if (!node) {
    return null;
  }

  let element: HTMLElement | null = node instanceof HTMLElement ? node : (node.parentElement ?? null);
  while (element) {
    const blockId = element.dataset?.quoteBlockId ?? element.dataset?.id;
    if (blockId) {
      return blockId;
    }
    element = element.parentElement;
  }

  return null;
};

const resolveQuoteContext = ({
  node,
  summaryContainer,
  transcriptContainer,
  todoContainer,
}: {
  node: Node | null;
  summaryContainer: HTMLDivElement | null;
  transcriptContainer: HTMLDivElement | null;
  todoContainer: HTMLDivElement | null;
}): { tab: TabValue; blockId: string | null } | null => {
  if (!node) {
    return null;
  }
  if (summaryContainer?.contains(node)) {
    return { tab: 'summary', blockId: resolveBlockId(node) };
  }
  if (transcriptContainer?.contains(node)) {
    return { tab: 'transcript', blockId: resolveBlockId(node) };
  }
  if (todoContainer?.contains(node)) {
    return { tab: 'todo', blockId: resolveBlockId(node) };
  }
  return null;
};

export const useEditReviewSelection = ({
  summaryContainerRef,
  transcriptContainerRef,
  todoContainerRef,
  popoverRef,
  onClearHighlight,
}: UseEditReviewSelectionParams) => {
  const [isPointerSelecting, setIsPointerSelecting] = useState(false);

  const clearSelection = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const selection = window.getSelection();
    if (selection?.rangeCount) {
      selection.removeAllRanges();
    }
  }, []);

  const handlePointerDownCapture = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const targetElement = event.target as HTMLElement | null;
      if (targetElement?.closest('[data-deadline-dialog]')) {
        return;
      }
      if (event.button !== 0 && event.pointerType !== 'touch' && event.pointerType !== 'pen') {
        return;
      }

      const targetNode = event.target as Node | null;
      if (popoverRef.current && targetNode && popoverRef.current.contains(targetNode)) {
        return;
      }

      onClearHighlight?.();
      setIsPointerSelecting(true);
    },
    [onClearHighlight, popoverRef],
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handlePointerUp = () => {
      setIsPointerSelecting(false);
    };

    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearSelection();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [clearSelection]);

  const resolveSelectionQuote = useCallback((): SelectionQuotePayload | null => {
    if (typeof window === 'undefined') {
      return null;
    }

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      return null;
    }

    const trimmed = selection.toString().trim();
    if (!trimmed) {
      return null;
    }

    const range = selection.getRangeAt(0);
    const summaryContainer = summaryContainerRef.current;
    const transcriptContainer = transcriptContainerRef.current;
    const todoContainer = todoContainerRef.current;

    const context =
      resolveQuoteContext({
        node: range.commonAncestorContainer ?? range.startContainer,
        summaryContainer,
        transcriptContainer,
        todoContainer,
      }) ??
      resolveQuoteContext({
        node: range.startContainer,
        summaryContainer,
        transcriptContainer,
        todoContainer,
      }) ??
      resolveQuoteContext({
        node: range.endContainer,
        summaryContainer,
        transcriptContainer,
        todoContainer,
      });

    if (!context) {
      return null;
    }

    return {
      text: trimmed,
      source: {
        tab: context.tab,
        blockId: context.blockId ?? null,
      },
    };
  }, [summaryContainerRef, transcriptContainerRef, todoContainerRef]);

  return {
    clearSelection,
    handlePointerDownCapture,
    isPointerSelecting,
    resolveSelectionQuote,
  };
};
