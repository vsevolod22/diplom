import { Button } from '@/shared/ui';
import { HighlightPopover } from '@omsimos/react-highlight-popover';
import { MessageSquareMore } from 'lucide-react';
import type { EditReviewSelectionPopoverProps } from './EditReviewTabs';

/**
 * Оборачивает контент review во всплывающий action для цитирования выделенного текста.
 * @returns Highlight popover с кнопкой отправки цитаты в чат поверх дочернего контента.
 */
export const EditReviewSelectionPopover = ({
  className,
  popoverRef,
  isPointerSelecting,
  isChatEnabled,
  resolveSelectionQuote,
  onQuoteToChat,
  children,
}: EditReviewSelectionPopoverProps) => (
  <HighlightPopover
    className={className}
    alignment="center"
    offset={{ y: 0 }}
    minSelectionLength={1}
    zIndex={50}
    renderPopover={({ selection }) => {
      const quote = selection.trim() ? resolveSelectionQuote() : null;
      if (!quote || isPointerSelecting) {
        return null;
      }

      return (
        <div
          ref={popoverRef}
          className="relative"
          style={{ transform: 'translateY(calc(-100% - 25px))' }}
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <Button
            variant="ghost"
            className="size-8 rounded-md border border-fill-quaternary bg-background hover:bg-fill-secondary"
            disabled={!isChatEnabled}
            onClick={() => onQuoteToChat(quote)}
          >
            <MessageSquareMore className="size-4 text-text-secondary" strokeWidth={2} />
          </Button>
        </div>
      );
    }}
  >
    {children}
  </HighlightPopover>
);
