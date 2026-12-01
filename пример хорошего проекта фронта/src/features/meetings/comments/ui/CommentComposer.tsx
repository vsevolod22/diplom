import { type FormEvent, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SendHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  MeetingMentionSuggestions,
  filterMeetingMentionCandidates,
  findMeetingMentionMatch,
  insertMeetingMentionToken,
  normalizeMeetingMentionIds,
  syncMeetingMentionIdsWithText,
} from '@/features/meetings/mentions';
import {
  areMentionIdsEqual,
  lockMentionScrollBoundary,
  resolveMentionPopoverContainers,
  resolveMentionPopoverSide,
  resolveMentionScrollLockTarget,
} from '../model/modules/comment-composer-mentions';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
  Popover,
  PopoverAnchor,
} from '@/shared/ui';
import { cn } from '@/shared/utils';

import type { CommentInputProps } from '../model/types/comments-sidebar-ui.types';

const EMPTY_MENTION_DIRECTORY = new Map();

export const CommentInput = ({
  value,
  placeholder,
  disabled = false,
  className,
  onChange,
  onSubmit,
  sizeVariant = 'default',
  submitLabel,
  onCancel,
  cancelLabel,
  isSubmitting = false,
  mentionCandidates,
  mentionDirectory,
  initialMentionIds,
}: CommentInputProps) => {
  const { t } = useTranslation('meetings');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mentionAnchorRef = useRef<HTMLDivElement | null>(null);
  const pendingCaretPositionRef = useRef<number | null>(null);
  const wasMentionSuggestionsOpenRef = useRef(false);
  const [mentionPopoverPortalContainer, setMentionPopoverPortalContainer] = useState<HTMLElement | null>(
    null,
  );
  const [mentionPopoverSide, setMentionPopoverSide] = useState<'top' | 'bottom'>('top');
  const resolvedMentionDirectory = mentionDirectory ?? EMPTY_MENTION_DIRECTORY;
  const resolvedMentionCandidates = useMemo(() => mentionCandidates ?? [], [mentionCandidates]);
  const normalizedInitialMentionIds = useMemo(
    () => normalizeMeetingMentionIds(initialMentionIds),
    [initialMentionIds],
  );
  const [mentionIds, setMentionIds] = useState<string[]>(normalizedInitialMentionIds);
  const [highlightedSuggestionIndex, setHighlightedSuggestionIndex] = useState(0);
  const [mentionCaretPosition, setMentionCaretPosition] = useState<number | null>(null);
  const trimmedValue = value.trim();
  const isSubmitDisabled = disabled || isSubmitting || trimmedValue.length === 0;
  const resolvedPlaceholder = placeholder ?? t('comments.placeholder');
  const resolvedCancelLabel = cancelLabel ?? t('comments.cancel');
  const mentionMatch = useMemo(() => {
    if (mentionCaretPosition === null) {
      return null;
    }

    return findMeetingMentionMatch(value, mentionCaretPosition);
  }, [mentionCaretPosition, value]);
  const mentionSuggestions = useMemo(() => {
    if (!mentionMatch) {
      return [];
    }

    return filterMeetingMentionCandidates(resolvedMentionCandidates, mentionMatch.query);
  }, [mentionMatch, resolvedMentionCandidates]);
  const isMentionSuggestionsOpen =
    !disabled && mentionMatch !== null && mentionSuggestions.length > 0;

  const focusTextarea = () => {
    textareaRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    setMentionIds((current) =>
      areMentionIdsEqual(current, normalizedInitialMentionIds) ? current : normalizedInitialMentionIds,
    );
  }, [normalizedInitialMentionIds]);

  useEffect(() => {
    setMentionIds((current) => {
      const nextMentionIds = syncMeetingMentionIdsWithText(value, current, resolvedMentionDirectory);
      return areMentionIdsEqual(current, nextMentionIds) ? current : nextMentionIds;
    });
  }, [resolvedMentionDirectory, value]);

  useEffect(() => {
    setHighlightedSuggestionIndex((current) => {
      if (!mentionSuggestions.length) {
        return 0;
      }

      return Math.min(current, mentionSuggestions.length - 1);
    });
  }, [mentionSuggestions]);

  useEffect(() => {
    const node = textareaRef.current;
    const nextCaretPosition = pendingCaretPositionRef.current;
    if (!node || nextCaretPosition === null) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      node.focus({ preventScroll: true });
      node.setSelectionRange(nextCaretPosition, nextCaretPosition);
      pendingCaretPositionRef.current = null;
      setMentionCaretPosition(nextCaretPosition);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [value]);

  useLayoutEffect(() => {
    const anchorNode = mentionAnchorRef.current;
    if (!anchorNode) {
      return;
    }

    const { portalContainer, collisionBoundary } = resolveMentionPopoverContainers(anchorNode);

    setMentionPopoverPortalContainer((current) =>
      current === portalContainer ? current : portalContainer,
    );

    if (isMentionSuggestionsOpen && !wasMentionSuggestionsOpenRef.current) {
      setMentionPopoverSide(
        resolveMentionPopoverSide({
          anchorElement: anchorNode,
          boundaryElement: collisionBoundary,
          suggestionsCount: mentionSuggestions.length,
        }),
      );
    }

    wasMentionSuggestionsOpenRef.current = isMentionSuggestionsOpen;
  }, [isMentionSuggestionsOpen, mentionSuggestions.length]);

  useLayoutEffect(() => {
    if (!isMentionSuggestionsOpen) {
      return;
    }

    const anchorNode = mentionAnchorRef.current;
    if (!anchorNode) {
      return;
    }

    const scrollLockTarget = resolveMentionScrollLockTarget(anchorNode);

    if (!scrollLockTarget) {
      return;
    }

    return lockMentionScrollBoundary(scrollLockTarget);
  }, [isMentionSuggestionsOpen]);

  const submitCurrentValue = async () => {
    if (isSubmitDisabled) {
      return;
    }

    const normalizedMentionIds = syncMeetingMentionIdsWithText(
      value,
      mentionIds,
      resolvedMentionDirectory,
    );
    setMentionIds((current) =>
      areMentionIdsEqual(current, normalizedMentionIds) ? current : normalizedMentionIds,
    );
    setMentionCaretPosition(null);
    focusTextarea();
    await onSubmit({
      text: value,
      mentions: normalizedMentionIds,
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitCurrentValue();
  };

  const updateMentionCaret = (nextValue: string, nextCaretPosition: number | null) => {
    if (nextCaretPosition === null) {
      setMentionCaretPosition(null);
      return;
    }

    setMentionCaretPosition(Math.max(0, Math.min(nextCaretPosition, nextValue.length)));
  };

  const handleSelectMention = (candidateId: string) => {
    if (!mentionMatch) {
      return;
    }

    const candidate = mentionSuggestions.find((item) => item.id === candidateId);
    if (!candidate) {
      return;
    }

    const { nextText, nextCaretPosition } = insertMeetingMentionToken({
      text: value,
      match: mentionMatch,
      candidate,
    });
    const nextMentionIds = normalizeMeetingMentionIds([
      ...syncMeetingMentionIdsWithText(nextText, mentionIds, resolvedMentionDirectory),
      candidate.id,
    ]);

    pendingCaretPositionRef.current = nextCaretPosition;
    setMentionIds(nextMentionIds);
    setHighlightedSuggestionIndex(0);
    onChange(nextText);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isMentionSuggestionsOpen) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setHighlightedSuggestionIndex((current) =>
          mentionSuggestions.length ? (current + 1) % mentionSuggestions.length : 0,
        );
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlightedSuggestionIndex((current) =>
          mentionSuggestions.length
            ? (current - 1 + mentionSuggestions.length) % mentionSuggestions.length
            : 0,
        );
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        setMentionCaretPosition(null);
        setHighlightedSuggestionIndex(0);
        return;
      }

      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const highlightedMention = mentionSuggestions[highlightedSuggestionIndex];
        if (highlightedMention) {
          handleSelectMention(highlightedMention.id);
        }
        return;
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!isSubmitDisabled) {
        void submitCurrentValue();
      }
    }
  };

  const handleChange = (nextValue: string, nextCaretPosition: number | null) => {
    const nextMentionIds = syncMeetingMentionIdsWithText(nextValue, mentionIds, resolvedMentionDirectory);
    setMentionIds((current) =>
      areMentionIdsEqual(current, nextMentionIds) ? current : nextMentionIds,
    );
    onChange(nextValue);
    updateMentionCaret(nextValue, nextCaretPosition);
  };

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) {
      return;
    }
    const minHeight = sizeVariant === 'compact' ? 35 : 40;
    const maxHeight = sizeVariant === 'compact' ? 120 : 200;
    node.style.height = 'auto';
    const nextHeight = Math.min(Math.max(node.scrollHeight, minHeight), maxHeight);
    node.style.height = `${nextHeight}px`;
  }, [sizeVariant, value]);

  const containerClass =
    sizeVariant === 'compact'
      ? 'min-h-[35px] items-end rounded-xl border-none bg-comment-quote-bg px-2 py-0 shadow-none has-[[data-slot=input-group-control]:focus-visible]:ring-0 has-[[data-slot=input-group-control]:focus-visible]:border-none'
      : 'min-h-[52px] rounded-xl items-start border-none bg-fill-tertiary px-2 py-2 shadow-none has-[[data-slot=input-group-control]:focus-visible]:ring-0 has-[[data-slot=input-group-control]:focus-visible]:border-none';

  const textareaClass =
    sizeVariant === 'compact'
      ? 'w-full min-h-[35px] max-h-[120px] items-end resize-none overflow-y-auto outline-none border-none bg-transparent px-2 py-2 text-sm font-medium text-comment-primary placeholder:text-comment-secondary leading-5 focus-visible:ring-0 focus-visible:border-none focus-visible:outline-none'
      : 'w-full min-h-[40px] max-h-[200px] bg-fill-tertiary light:bg-white items-end resize-none overflow-y-auto outline-none border-none px-1 py-2 text-sm font-medium text-comment-primary placeholder:text-comment-secondary focus-visible:ring-0 focus-visible:border-none focus-visible:outline-none';

  const textareaRows = sizeVariant === 'compact' ? 1 : 1;

  return (
    <form onSubmit={handleSubmit} className={cn('w-full', className)}>
      <Popover open={isMentionSuggestionsOpen}>
        <PopoverAnchor asChild>
          <div ref={mentionAnchorRef} className="w-full">
            <InputGroup className={containerClass}>
              <InputGroupTextarea
                ref={textareaRef}
                value={value}
                onChange={(event) =>
                  handleChange(event.target.value, event.target.selectionStart ?? event.target.value.length)
                }
                disabled={disabled}
                placeholder={resolvedPlaceholder}
                rows={textareaRows}
                className={textareaClass}
                onKeyDown={handleKeyDown}
                onClick={(event) =>
                  updateMentionCaret(event.currentTarget.value, event.currentTarget.selectionStart)
                }
                onKeyUp={(event) =>
                  updateMentionCaret(event.currentTarget.value, event.currentTarget.selectionStart)
                }
                onBlur={() => {
                  setMentionCaretPosition(null);
                  setHighlightedSuggestionIndex(0);
                }}
              />
              <InputGroupAddon align="inline-end" className="pr-1 items-end">
                <InputGroupButton
                  type="submit"
                  variant="ghost"
                  size={submitLabel ? 'sm' : 'icon-xs'}
                  className={submitLabel ? 'h-8 px-2' : 'size-6 p-0'}
                  disabled={isSubmitDisabled}
                >
                  {submitLabel ? (
                    <span className="text-xs font-semibold text-primary">{submitLabel}</span>
                  ) : (
                    <SendHorizontal className="size-4 text-primary" />
                  )}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </div>
        </PopoverAnchor>
        <MeetingMentionSuggestions
          open={isMentionSuggestionsOpen}
          suggestions={mentionSuggestions}
          highlightedIndex={highlightedSuggestionIndex}
          onSelect={(candidate) => handleSelectMention(candidate.id)}
          side={mentionPopoverSide}
          portalContainer={mentionPopoverPortalContainer}
        />
      </Popover>
      {onCancel && (
        <div className="mt-1 flex justify-end">
          <button
            type="button"
            className="text-xs font-semibold text-secondary transition-colors hover:text-primary disabled:opacity-50"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            {resolvedCancelLabel}
          </button>
        </div>
      )}
    </form>
  );
};
