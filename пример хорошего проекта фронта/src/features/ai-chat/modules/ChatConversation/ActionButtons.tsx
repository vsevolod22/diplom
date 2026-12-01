import { memo, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import Copy from '@/assets/icons/Copy.svg?react';
import NewChat from '@/assets/icons/NewChat.svg?react';
import TryAgain from '@/assets/icons/TryAgain.svg?react';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/shared/ui';
import { cn } from '@/shared/utils';
import type { AiChatUiMessage } from '../../model/types';

import { resolveAiChatActionButtonsLabels } from '../ai-chat.constants';
import {
  createAiChatPopoverVisibilityHandlers,
  preventAiChatPopoverAutoFocus,
} from './action-buttons.helpers';

interface ActionButtonsProps {
  lastAssistantMessage: AiChatUiMessage | null;
  onCopy: () => void;
  onRetry: () => void;
  onReset: () => void;
  canRetry: boolean;
  isCopySuccess: boolean;
}

export const ActionButtons = memo(
  ({
    lastAssistantMessage,
    onCopy,
    onRetry,
    onReset,
    canRetry,
    isCopySuccess,
  }: ActionButtonsProps) => {
    const { t } = useTranslation('ai-chat');
    const [isCopyPopoverOpen, setIsCopyPopoverOpen] = useState(false);
    const [isNewChatPopoverOpen, setIsNewChatPopoverOpen] = useState(false);
    const { copyLabel, copiedLabel, retryLabel, newChatLabel } = resolveAiChatActionButtonsLabels(t);

    const copyPopoverHandlers = useMemo(
      () => createAiChatPopoverVisibilityHandlers(setIsCopyPopoverOpen),
      [],
    );
    const newChatPopoverHandlers = useMemo(
      () => createAiChatPopoverVisibilityHandlers(setIsNewChatPopoverOpen),
      [],
    );

    return (
      <div className="flex flex-wrap items-center gap-2">
        <Popover open={isCopyPopoverOpen} onOpenChange={setIsCopyPopoverOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={isCopySuccess ? copiedLabel : copyLabel}
              className="group size-8.5 rounded-xl bg-fill-secondary text-text-tertiary border-2 border-fill-quaternary gap-0 hover:gap-2 transition-all duration-200 hover:bg-fill-tertiary"
              onClick={onCopy}
              {...copyPopoverHandlers}
              disabled={!lastAssistantMessage}
            >
              <span className="relative flex items-center justify-center">
                <Copy
                  className={cn('size-4 transition-opacity duration-200', isCopySuccess && 'opacity-0')}
                />
                <Check
                  className={cn(
                    'absolute size-4 transition-opacity duration-200',
                    isCopySuccess ? 'opacity-100' : 'opacity-0',
                  )}
                />
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="center"
            sideOffset={8}
            onOpenAutoFocus={preventAiChatPopoverAutoFocus}
            onCloseAutoFocus={preventAiChatPopoverAutoFocus}
            className="pointer-events-none w-auto rounded-xl border border-fill-quaternary bg-fill-tertiary px-3 py-2 text-sm font-semibold text-text-tertiary shadow-md"
          >
            {isCopySuccess ? copiedLabel : copyLabel}
          </PopoverContent>
        </Popover>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={retryLabel}
          className="group h-8.5 rounded-xl bg-fill-secondary text-text-tertiary border-2 border-fill-quaternary gap-2 transition-all duration-200 hover:bg-fill-tertiary"
          onClick={onRetry}
          disabled={!canRetry}
        >
          <TryAgain className="size-4" />
          <span className="font-base">{retryLabel}</span>
        </Button>
        <Popover open={isNewChatPopoverOpen} onOpenChange={setIsNewChatPopoverOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={newChatLabel}
              className="group size-8.5 rounded-xl bg-fill-secondary text-text-tertiary border-2 border-fill-quaternary gap-0 hover:gap-2 transition-all duration-200 hover:bg-fill-tertiary"
              onClick={onReset}
              {...newChatPopoverHandlers}
            >
              <NewChat className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="center"
            sideOffset={8}
            onOpenAutoFocus={preventAiChatPopoverAutoFocus}
            onCloseAutoFocus={preventAiChatPopoverAutoFocus}
            className="pointer-events-none w-auto rounded-xl border border-fill-quaternary bg-fill-tertiary px-3 py-2 text-sm font-semibold text-text-tertiary shadow-md"
          >
            {newChatLabel}
          </PopoverContent>
        </Popover>
      </div>
    );
  },
);

ActionButtons.displayName = 'ActionButtons';
