import {
  createAiChatPopoverVisibilityHandlers,
  preventAiChatPopoverAutoFocus,
} from '@/features/ai-chat/modules/ChatConversation/action-buttons.helpers';
import { resolveAiChatTextareaHeight } from '@/features/ai-chat/modules/ChatComposer/chat-input.helpers';
import { formatAiChatThreadIdPreview } from '@/features/ai-chat/modules/ChatThreads/threads-pane.helpers';
import type { FocusEvent, MouseEvent } from 'react';

describe('ai-chat widget ui helpers', () => {
  it('formats long thread ids into compact preview labels', () => {
    expect(formatAiChatThreadIdPreview('1234567890abcdef')).toBe('1234567890abcdef');
    expect(formatAiChatThreadIdPreview('1234567890abcdefXYZ')).toBe('12345678...fXYZ');
  });

  it('clamps textarea height between widget boundaries', () => {
    expect(resolveAiChatTextareaHeight(12)).toBe(40);
    expect(resolveAiChatTextareaHeight(140)).toBe(140);
    expect(resolveAiChatTextareaHeight(420)).toBe(200);
  });

  it('builds shared popover visibility handlers for hover/focus interactions', () => {
    let isOpen = false;
    const handlers = createAiChatPopoverVisibilityHandlers((open) => {
      isOpen = open;
    });

    handlers.onMouseEnter({} as MouseEvent<HTMLElement>);
    expect(isOpen).toBe(true);

    handlers.onMouseLeave({} as MouseEvent<HTMLElement>);
    expect(isOpen).toBe(false);

    handlers.onFocus({} as FocusEvent<HTMLElement>);
    expect(isOpen).toBe(true);

    handlers.onBlur({} as FocusEvent<HTMLElement>);
    expect(isOpen).toBe(false);
  });

  it('prevents popover auto focus side effects', () => {
    const preventDefault = jest.fn();

    preventAiChatPopoverAutoFocus({ preventDefault } as unknown as Event);

    expect(preventDefault).toHaveBeenCalledTimes(1);
  });
});
