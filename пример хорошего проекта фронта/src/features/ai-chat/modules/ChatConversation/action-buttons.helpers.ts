import type { FocusEventHandler, MouseEventHandler } from 'react';

export interface AiChatPopoverVisibilityHandlers {
  onMouseEnter: MouseEventHandler<HTMLElement>;
  onMouseLeave: MouseEventHandler<HTMLElement>;
  onFocus: FocusEventHandler<HTMLElement>;
  onBlur: FocusEventHandler<HTMLElement>;
}

export const createAiChatPopoverVisibilityHandlers = (
  setOpen: (open: boolean) => void,
): AiChatPopoverVisibilityHandlers => ({
  onMouseEnter: () => setOpen(true),
  onMouseLeave: () => setOpen(false),
  onFocus: () => setOpen(true),
  onBlur: () => setOpen(false),
});

export const preventAiChatPopoverAutoFocus = (event: Event): void => {
  event.preventDefault();
};
