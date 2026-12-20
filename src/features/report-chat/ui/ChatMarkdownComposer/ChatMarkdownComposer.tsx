import { useTheme } from '@/shared/hooks/useTheme';
import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';
import { SCAN_CHAT_INPUT_BYTE_LIMIT } from '../../model/scanChatInputFeedback';
import { useLayoutEffect, useRef, useState, type ClipboardEvent, type RefObject } from 'react';
import { BlockNoteSchema, defaultBlockSpecs, defaultStyleSpecs } from '@blocknote/core';
import { useCreateBlockNote, BlockNoteViewRaw } from '@blocknote/react';
import { Bold, Italic, List, ListOrdered, Code, Braces, Heading2 } from 'lucide-react';
import '@blocknote/react/style.css';
import './chat-markdown-composer.css';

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
const tools = [
  { format: 'bold', label: 'Жирный текст', icon: Bold },
  { format: 'italic', label: 'Курсив', icon: Italic },
  { format: 'heading', label: 'Заголовок', icon: Heading2 },
  { format: 'bulletListItem', label: 'Список', icon: List },
  { format: 'numberedListItem', label: 'Нумерованный список', icon: ListOrdered },
  { format: 'code', label: 'Код в строке', icon: Code },
  { format: 'codeBlock', label: 'Блок кода', icon: Braces },
] as const;
type Format = (typeof tools)[number]['format'];

export function ChatMarkdownComposer({
  value,
  onChange,
  onSubmit,
  textareaRef,
  disabled,
  sending,
  invalid,
  describedBy,
}: ChatComposerProps) {
  const theme = useTheme();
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
  const appliedValue = useRef<string | null>(null);
  const replacing = useRef(false);
  const formatting = useRef(false);
  const toolbarSelection = useRef<ReturnType<typeof editor.prosemirrorState.selection.getBookmark> | null>(
    null,
  );
  const toolbar = useRef<HTMLDivElement>(null);
  const [, refreshSelection] = useState(0);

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

  useLayoutEffect(() => {
    // Keep the locked editor and its undo history intact during the request.
    if (sending || appliedValue.current === value) {
      return;
    }

    replacing.current = true;
    try {
      // The HTML round-trip in BlockNote collapses code whitespace and strips
      // destinations (links are deliberately disabled in this editor).
      const code = /^```([\w+-]*)\n([\s\S]*?)\n```$/u.exec(value);
      const blocks =
        code && !code[2].includes('\n```')
          ? [{ type: 'codeBlock' as const, props: { language: code[1] || 'text' }, content: code[2] }]
          : /\]\(https?:\/\/|__\w+__/iu.test(value)
            ? [{ type: 'paragraph' as const, content: value }]
            : value
              ? editor.tryParseMarkdownToBlocks(value)
              : [];
      editor.transact((tr) => {
        tr.setMeta('addToHistory', false);
        editor.replaceBlocks(editor.document, blocks.length ? blocks : [{ type: 'paragraph' }]);
        editor.setTextCursorPosition(editor.document.at(-1)!, 'end');
      });
      toolbarSelection.current = null;
      // Keep the exact supplied draft until the user actually edits it. In particular,
      // retry preparation must not rewrite or truncate the server's saved question.
      appliedValue.current = value;
    } finally {
      replacing.current = false;
    }
  }, [editor, sending, value]);

  function copySelection(event: ClipboardEvent<HTMLDivElement>) {
    const input = textareaRef.current;

    if (!input?.contains(event.target as Node) || (event.type === 'cut' && disabled)) {
      return;
    }

    const { doc, selection } = editor.prosemirrorState;

    if (selection.empty) {
      return;
    }

    let includesCode = false;
    doc.nodesBetween(selection.from, selection.to, (node) => {
      if (node.type.name === 'codeBlock') {
        includesCode = true;
      }

      return !includesCode;
    });

    if (!includesCode) {
      return;
    }

    const text = doc.textBetween(selection.from, selection.to, '\n', '\n');
    event.preventDefault();
    event.stopPropagation();
    event.clipboardData.setData('text/plain', text);

    if (event.type === 'cut') {
      editor.transact((tr) => {
        tr.deleteSelection().scrollIntoView();
      });
    }
  }

  function publish() {
    if (replacing.current || formatting.current || disabled) {
      return;
    }

    // BlockNote 0.41 exports synchronously: no pending promise can restore an old
    // document after an external reset, retry, or owner-scope unmount.
    // The serializer always adds a final newline, including for a single paragraph.
    const { doc } = editor.prosemirrorState;
    const markdown = doc.textContent.trim()
      ? editor.blocksToMarkdownLossy(editor.document).replace(/\n$/u, '')
      : '';

    if (appliedValue.current === markdown) {
      return;
    }

    appliedValue.current = markdown;

    if (utf8Bytes(markdown) > SCAN_CHAT_INPUT_BYTE_LIMIT) {
      onChange(markdown, doc.textBetween(0, doc.content.size, '\n', '\n'));
    } else {
      onChange(markdown);
    }
  }

  function active(kind: Format) {
    if (kind === 'bold' || kind === 'italic' || kind === 'code') {
      return !!editor.getActiveStyles()[kind];
    }

    return selectedBlocks().every((block) =>
      kind === 'heading' ? block.type === 'heading' && block.props.level === 2 : block.type === kind,
    );
  }

  function selectedBlocks() {
    const blocks = editor.getSelection()?.blocks;
    const populated = blocks?.filter(
      (block) => (block.content?.length ?? 0) > 0 || block.children.length > 0,
    );

    return populated?.length ? populated : [editor.getTextCursorPosition().block];
  }

  function format(kind: Format) {
    if (disabled) {
      return;
    }

    const fromToolbar = toolbar.current?.contains(document.activeElement);
    const before = editor.prosemirrorState.doc;
    formatting.current = true;
    try {
      if (kind === 'bold' || kind === 'italic' || kind === 'code') {
        // toggleStyles dispatches its own Tiptap transaction. Finish restoring
        // the bookmark before it runs, otherwise the outer transaction is stale.
        const bookmark = toolbarSelection.current;

        if (bookmark) {
          editor.transact((tr) => {
            tr.setSelection(bookmark.resolve(tr.doc));
          });
        }

        editor.toggleStyles({ [kind]: true });
      } else {
        editor.transact((tr) => {
          if (toolbarSelection.current) {
            tr.setSelection(toolbarSelection.current.resolve(tr.doc));
          }

          const blocks = selectedBlocks();
          const toggleOff = active(kind);
          // BlockNote's block selection API omits text offsets and selection direction.
          // Map the exact ProseMirror bookmark through the single formatting transaction.
          const selection = tr.selection.getBookmark();
          const mappingStart = tr.mapping.maps.length;
          for (const block of blocks) {
            if (toggleOff) {
              editor.updateBlock(block, { type: 'paragraph' });
            } else if (kind === 'heading') {
              editor.updateBlock(block, { type: 'heading', props: { level: 2 } });
            } else {
              editor.updateBlock(block, { type: kind });
            }
          }
          tr.setSelection(selection.map(tr.mapping.slice(mappingStart)).resolve(tr.doc));
        });
      }
    } finally {
      formatting.current = false;
    }
    // Keyboard users can keep navigating the tools and return with Escape.
    toolbarSelection.current = fromToolbar ? editor.prosemirrorState.selection.getBookmark() : null;

    if (!fromToolbar) {
      editor.focus();
    }

    // Publish the committed document: update callbacks can see the previous
    // formatting while BlockNote is still closing the toolbar transaction.
    if (!before.eq(editor.prosemirrorState.doc)) {
      publish();
    }

    refreshSelection((current) => current + 1);
  }

  return (
    <div
      className="scan-chat-editor"
      data-disabled={disabled || undefined}
      data-sending={sending || undefined}
      onCopyCapture={copySelection}
      onCutCapture={copySelection}
      onDropCapture={(event) => event.preventDefault()}
      onKeyDownCapture={(event) => {
        if (
          onSubmit &&
          event.key === 'Enter' &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          event.nativeEvent.keyCode !== 229 &&
          event.target instanceof Node &&
          editor.domElement?.contains(event.target)
        ) {
          if (!event.shiftKey) {
            // Claim before BlockNote splits a paragraph/list/code block or a form can submit.
            event.preventDefault();
            event.stopPropagation();

            if (!disabled && !event.repeat) {
              onSubmit();
            }

            return;
          }

          if (!disabled && editor.getTextCursorPosition().block.type === 'codeBlock') {
            // BlockNote normally exits code on Shift+Enter; chat uses it for a literal newline.
            event.preventDefault();
            event.stopPropagation();
            editor.transact((tr) => {
              tr.insertText('\n');
            });

            return;
          }
        }

        if (disabled || event.nativeEvent.isComposing || !(event.target instanceof Node)) {
          return;
        }

        if (
          event.key === 'Escape' &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          toolbar.current?.contains(event.target)
        ) {
          event.preventDefault();
          event.stopPropagation();
          const selection = toolbarSelection.current;

          if (selection) {
            editor.transact((tr) => {
              tr.setSelection(selection.resolve(tr.doc));
            });
          }

          toolbarSelection.current = null;
          editor.domElement?.focus({ preventScroll: true });
        }
      }}
      onBlurCapture={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          toolbar.current?.contains(event.relatedTarget) &&
          textareaRef.current?.contains(event.target)
        ) {
          toolbarSelection.current = editor.prosemirrorState.selection.getBookmark();
        }
      }}
      onFocusCapture={(event) => {
        if (textareaRef.current?.contains(event.target)) {
          toolbarSelection.current = null;
        }

        if (toolbar.current?.contains(event.target)) {
          event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        }
      }}
      onMouseDown={(event) => {
        if (
          disabled ||
          event.button !== 0 ||
          !(event.target instanceof HTMLElement) ||
          event.target.closest('.scan-chat-editor__toolbar, .bn-block-content')
        ) {
          return;
        }

        // Padding outside a text block is still part of the writing surface.
        event.preventDefault();
        toolbarSelection.current = null;
        editor.setTextCursorPosition(editor.document.at(-1)!, 'end');
        editor.focus();
      }}
      onKeyDown={(event) => {
        // Shift+Enter (and standalone editors) edit without reaching the parent form.
        if (event.key === 'Enter') {
          event.stopPropagation();
        }

        // Tab/Shift+Tab still belong to BlockNote's nesting shortcuts.
        if (
          !disabled &&
          !event.nativeEvent.isComposing &&
          !event.defaultPrevented &&
          event.key === 'F10' &&
          event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          event.target instanceof Node &&
          editor.domElement?.contains(event.target)
        ) {
          const first = toolbar.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');

          if (!first) {
            return;
          }

          event.preventDefault();
          event.stopPropagation();
          const selection = window.getSelection();
          const input = editor.domElement;

          // Native selectionchange can lag behind fast keys. Commit both endpoints before
          // blur bookmarks the model; setTextSelection retains their backward direction too.
          if (
            selection?.anchorNode?.nodeType === Node.TEXT_NODE &&
            selection.focusNode?.nodeType === Node.TEXT_NODE &&
            input?.contains(selection.anchorNode) &&
            input.contains(selection.focusNode)
          ) {
            const view = editor.prosemirrorView;
            editor._tiptapEditor.commands.setTextSelection({
              from: view.posAtDOM(selection.anchorNode, selection.anchorOffset),
              to: view.posAtDOM(selection.focusNode, selection.focusOffset),
            });
          }

          first.focus({ preventScroll: true });
        }
      }}
    >
      <div
        ref={toolbar}
        className="scan-chat-editor__toolbar"
        role="group"
        aria-label="Форматирование Markdown"
        aria-description="Alt+F10 — к форматированию; Escape — обратно к тексту."
      >
        <div className="scan-chat-editor__tools">
          {tools.map(({ format: kind, label, icon: Icon }) => (
            <button
              key={kind}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={active(kind)}
              disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => format(kind)}
            >
              <Icon size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <BlockNoteViewRaw
        editor={editor}
        theme={theme}
        onChange={publish}
        onSelectionChange={() => refreshSelection((current) => current + 1)}
        formattingToolbar={false}
        linkToolbar={false}
        slashMenu={false}
        sideMenu={false}
        filePanel={false}
        tableHandles={false}
        emojiPicker={false}
        comments={false}
      />
    </div>
  );
}
