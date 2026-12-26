import { useLayoutEffect, type RefObject } from 'react';
import { BlockNoteSchema, defaultBlockSpecs, defaultStyleSpecs } from '@blocknote/core';
import { useCreateBlockNote } from '@blocknote/react';

export type ChatComposerProps = {
  value: string;
  onChange(value: string, visibleText?: string): void;
  onSubmit?(): void;
  // Legacy prop name retained; the ref now points to the actual contenteditable textbox.
  textareaRef: RefObject<HTMLElement | null>;
  disabled?: boolean;
  sending?: boolean;
  invalid?: boolean;
  describedBy?: string;
};

const schema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph: defaultBlockSpecs.paragraph,
    heading: defaultBlockSpecs.heading,
    bulletListItem: defaultBlockSpecs.bulletListItem,
    numberedListItem: {
      ...defaultBlockSpecs.numberedListItem,
      config: {
        ...defaultBlockSpecs.numberedListItem.config,
        propSchema: {
          ...defaultBlockSpecs.numberedListItem.config.propSchema,
          // 0.41's undefined default becomes a required ProseMirror attribute.
          start: { default: 1 },
        },
      },
    },
    codeBlock: defaultBlockSpecs.codeBlock,
  },

  styleSpecs: {
    bold: defaultStyleSpecs.bold,
    italic: defaultStyleSpecs.italic,
    code: defaultStyleSpecs.code,
  },
});

export function useChatEditor({ textareaRef, disabled, invalid, describedBy }: ChatComposerProps) {
  const editor = useCreateBlockNote({
    schema,
    trailingBlock: false,
    // BlockNote requires the link spec in its type-level schema, but the actual
    // ProseMirror link mark and its UI are removed, including automatic linking.
    disableExtensions: ['link', 'linkToolbar', 'dropFile'],
    placeholders: {
      default: 'Вопрос по отчёту…',
      heading: 'Заголовок',
      bulletListItem: 'Пункт',
      numberedListItem: 'Пункт',
    },
    domAttributes: {
      editor: {
        role: 'textbox',
        'aria-label': 'Вопрос чату',
        'aria-multiline': 'true',
        'aria-keyshortcuts': 'Alt+F10',
      },
    },
    // Only literal clipboard text is accepted: no HTML, linked images, files or URL fetching.
    pasteHandler: ({ event, editor: target }) => {
      event.preventDefault();
      const text = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n');

      if (!target.isEditable || !text) {
        return true;
      }

      if (target.getTextCursorPosition().block.type === 'codeBlock') {
        target.transact((tr) => {
          tr.insertText(text).scrollIntoView();
        });
      } else {
        target.insertInlineContent([text], { updateSelection: true });
      }

      return true;
    },
  });

  useLayoutEffect(() => {
    // BlockNote's `editable` view prop replaces its mount ref when it changes.
    // Update the mounted view in place so locking the composer doesn't tear it down.
    editor.isEditable = !disabled;
    const input = editor.domElement;
    textareaRef.current = input ?? null;

    if (input) {
      input.setAttribute('aria-disabled', String(!!disabled));
      input.setAttribute('aria-invalid', String(!!invalid));

      if (describedBy) {
        input.setAttribute('aria-describedby', describedBy);
      } else {
        input.removeAttribute('aria-describedby');
      }
    }

    return () => {
      if (textareaRef.current === input) {
        textareaRef.current = null;
      }
    };
  }, [editor, textareaRef, disabled, invalid, describedBy]);

  return editor;
}

export type ChatEditor = ReturnType<typeof useChatEditor>;
export type EditorBookmark = ReturnType<ChatEditor['prosemirrorState']['selection']['getBookmark']>;

export function moveToEnd(editor: ChatEditor) {
  editor.setTextCursorPosition(editor.document.at(-1)!, 'end');
}
