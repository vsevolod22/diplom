import { Avatar, AvatarFallback, AvatarImage, PopoverContent, Scroller } from '@/shared/ui';
import { cn, getInitials } from '@/shared/utils';

import type { MeetingMentionCandidate } from '../model/types';

interface MeetingMentionSuggestionsProps {
  open: boolean;
  suggestions: MeetingMentionCandidate[];
  highlightedIndex: number;
  onSelect: (candidate: MeetingMentionCandidate) => void;
  side: 'top' | 'bottom';
  portalContainer?: Element | DocumentFragment | null;
}

export const MeetingMentionSuggestions = ({
  open,
  suggestions,
  highlightedIndex,
  onSelect,
  side,
  portalContainer,
}: MeetingMentionSuggestionsProps) => {
  if (!open || suggestions.length === 0) {
    return null;
  }

  return (
    <PopoverContent
      container={portalContainer}
      align="start"
      side={side}
      sideOffset={8}
      avoidCollisions={false}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
      }}
      className="z-10 w-(--radix-popover-trigger-width) max-h-[min(14rem,var(--radix-popover-content-available-height))] overflow-hidden rounded-2xl border border-comment-sidebar-border bg-comment-sidebar-bg p-0 shadow-[0_18px_36px_rgba(15,23,42,0.28)]"
    >
      <Scroller className="max-h-56 flex w-full flex-col overflow-y-auto py-1">
        {suggestions.map((candidate, index) => {
          const isHighlighted = index === highlightedIndex;
          return (
            <button
              key={candidate.id}
              type="button"
              className={cn(
                'flex h-14 min-h-14 shrink-0 w-full items-center gap-3 border-b border-comment-sidebar-border/70 px-3 text-left transition-colors last:border-b-0',
                isHighlighted
                  ? 'bg-fill-tertiary'
                  : 'bg-transparent hover:bg-fill-tertiary/75',
              )}
              onMouseDown={(event) => {
                event.preventDefault();
                onSelect(candidate);
              }}
            >
              <Avatar className="size-8 rounded-full bg-fill-tertiary">
                {candidate.avatarUrl ? (
                  <AvatarImage
                    src={candidate.avatarUrl}
                    alt={candidate.displayName}
                    className="rounded-full"
                  />
                ) : null}
                <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
                  {getInitials(candidate.displayName) || '—'}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-sm text-comment-primary">
                  {candidate.displayName}
                </div>
                {candidate.email ? (
                  <div className="truncate text-xs text-comment-secondary">{candidate.email}</div>
                ) : null}
              </div>
            </button>
          );
        })}
      </Scroller>
    </PopoverContent>
  );
};
