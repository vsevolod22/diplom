import { FormEvent, KeyboardEvent, memo, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import Send from '@/assets/icons/ChatSend.svg?react';
import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';

import { resolveAiChatInputLabels } from '../ai-chat.constants';
import { resolveAiChatTextareaHeight } from './chat-input.helpers';

interface ChatInputProps {
  isSending: boolean;
  isInputDisabled: boolean;
  onSend: (text: string) => void;
}

export const ChatInput = memo(
  ({ isSending, isInputDisabled, onSend }: ChatInputProps) => {
    const { t } = useTranslation('ai-chat');
    const [inputValue, setInputValue] = useState('');
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const { inputPlaceholder } = resolveAiChatInputLabels(t);

    const isSubmitDisabled = isInputDisabled || !inputValue.trim();

    useEffect(() => {
      const node = textareaRef.current;
      if (!node) {
        return;
      }

      node.style.height = 'auto';
      const nextHeight = resolveAiChatTextareaHeight(node.scrollHeight);
      node.style.height = `${nextHeight}px`;
    }, [inputValue]);

    const submitCurrentValue = useCallback(() => {
      if (isSubmitDisabled) {
        return;
      }

      onSend(inputValue);
      setInputValue('');
    }, [inputValue, isSubmitDisabled, onSend]);

    const handleSubmit = useCallback(
      (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        submitCurrentValue();
      },
      [submitCurrentValue],
    );

    const handleTextareaKeyDown = useCallback(
      (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          submitCurrentValue();
        }
      },
      [submitCurrentValue],
    );

    return (
      <form
        onSubmit={handleSubmit}
        className="flex gap-2 rounded-2xl border-2 border-fill-quaternary bg-fill-secondary px-3 py-2 transition-colors"
      >
        <textarea
          ref={textareaRef}
          rows={1}
          className={cn(
            'flex-1 min-h-[40px] max-h-[200px] resize-none overflow-y-auto bg-transparent text-base font-medium leading-6 text-foreground outline-none placeholder:text-text-secondary',
            'disabled:cursor-not-allowed disabled:opacity-60',
          )}
          placeholder={inputPlaceholder}
          value={inputValue}
          onChange={(event) => setInputValue(event.target.value)}
          onKeyDown={handleTextareaKeyDown}
          disabled={isInputDisabled}
        />
        <Button
          type="submit"
          variant="ghost"
          size="icon"
          className="size-8 disabled:opacity-60"
          disabled={isSubmitDisabled}
        >
          {isSending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-5.5" />}
        </Button>
      </form>
    );
  },
);

ChatInput.displayName = 'ChatInput';
