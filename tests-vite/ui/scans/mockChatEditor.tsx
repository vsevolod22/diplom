import { vi } from 'vitest';

// Transport/history tests need controlled string input, not ProseMirror layout.
// Real BlockNote rendering, input rules, paste and focus are tested in Chromium
// by BlockNoteChatComposer.test.tsx and blocknote-chat-layout.mjs.
vi.mock('@/features/report-chat/ui/ChatMarkdownComposer/ChatMarkdownComposer', () => ({
  ChatMarkdownComposer: (props: {
    value: string;
    onChange(value: string): void;
    onSubmit?(): void;
    textareaRef: import('react').RefObject<HTMLElement | null>;
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
  }) => (
    <textarea
      aria-label="Вопрос чату"
      value={props.value}
      ref={(node) => {
        props.textareaRef.current = node;
      }}
      disabled={props.disabled}
      aria-invalid={props.invalid}
      aria-describedby={props.describedBy}
      onKeyDown={(event) => {
        if (
          props.onSubmit &&
          event.key === 'Enter' &&
          !event.shiftKey &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          event.nativeEvent.keyCode !== 229
        ) {
          event.preventDefault();
          event.stopPropagation();

          if (!props.disabled && !event.repeat) {
            props.onSubmit();
          }
        }
      }}
      onChange={(event) => props.onChange(event.target.value)}
    />
  ),
}));
