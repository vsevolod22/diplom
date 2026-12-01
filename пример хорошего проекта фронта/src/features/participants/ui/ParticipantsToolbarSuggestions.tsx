import { Avatar, AvatarFallback, AvatarImage, ComboboxContent, ComboboxItem, Scroller } from '@/shared/ui';
import { cn } from '@/shared/utils';
import type { ParticipantsToolbarSuggestionsProps } from '../model/participants-toolbar.types';

export const ParticipantsToolbarSuggestions = ({
  isOpen,
  suggestions,
  showEmptyState,
  emptyMessage,
  onSuggestionSelect,
}: ParticipantsToolbarSuggestionsProps) => {
  if (!isOpen) {
    return null;
  }

  return (
    <ComboboxContent
      className={cn(
        'cursor-pointer',
        'max-h-72 rounded-2xl border border-fill-quaternary bg-fill-secondary p-0 shadow-lg',
        isOpen && 'rounded-t-none',
      )}
    >
      {suggestions.length > 0 && (
        <Scroller className="flex max-h-72 w-full flex-col gap-2.5">
          {suggestions.map(({ raw, displayName, initials }) => (
            <ComboboxItem
              key={raw.id}
              value={raw.id}
              label={displayName}
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onPointerUp={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onSuggestionSelect(raw.id);
              }}
              className="cursor-pointer px-3 py-2 transition-colors hover:bg-fill-tertiary"
            >
              <div className="flex items-center gap-3">
                <Avatar className="size-8 rounded-lg bg-fill-tertiary">
                  {raw.avatar ? (
                    <AvatarImage src={raw.avatar} alt={displayName} className="rounded-lg" />
                  ) : null}
                  <AvatarFallback className="rounded-lg bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-sm text-text-quaternary">{displayName}</span>
                </div>
              </div>
            </ComboboxItem>
          ))}
        </Scroller>
      )}

      {showEmptyState ? (
        <div className="px-3 py-3.5 text-center text-sm text-text-secondary">{emptyMessage}</div>
      ) : null}
    </ComboboxContent>
  );
};
