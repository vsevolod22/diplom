import { useTheme } from '@/shared/hooks/useTheme';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { BlockNoteSchema, defaultBlockSpecs, defaultStyleSpecs } from '@blocknote/core';
import { useCreateBlockNote, BlockNoteViewRaw } from '@blocknote/react';
import { Bold, Italic, List, ListOrdered, Code, Braces, Heading2 } from 'lucide-react';
import '@blocknote/react/style.css';
import './chat-markdown-composer.css';

type Props = {
  value: string;
  onChange(value: string): void;
  onSubmit?(): void;
  // Legacy prop name retained; the ref now points to the actual contenteditable textbox.
  textareaRef: RefObject<HTMLElement | null>;
  disabled?: boolean;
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

export function ChatMarkdownComposer({ value, onChange, onSubmit, textareaRef, disabled, invalid, describedBy }: Props) {
  const theme = useTheme();
  const editor = useCreateBlockNote({
    schema,
    // BlockNote requires the link spec in its type-level schema, but the actual
    // ProseMirror link mark and its UI are removed, including automatic linking.
    disableExtensions: ['link', 'linkToolbar', 'dropFile'],
    placeholders: { default: 'Вопрос по отчёту…' },
    domAttributes: { editor: { role: 'textbox', 'aria-label': 'Вопрос чату', 'aria-multiline': 'true', 'aria-keyshortcuts': 'Alt+F10' } },
    // Only literal clipboard text is accepted: no HTML, linked images, files or URL fetching.
    pasteHandler: ({ event, editor: target }) => {
      event.preventDefault();
      const text = event.clipboardData?.getData('text/plain');
      if (target.isEditable && text) target.pasteText(text);
      return true;
    },
  });
  const appliedValue = useRef<string | null>(null);
  const replacing = useRef(false);
  const toolbarSelection = useRef<ReturnType<typeof editor.prosemirrorState.selection.getBookmark> | null>(null);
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
      if (describedBy) input.setAttribute('aria-describedby', describedBy);
      else input.removeAttribute('aria-describedby');
    }
    return () => { if (textareaRef.current === input) textareaRef.current = null; };
  }, [editor, textareaRef, disabled, invalid, describedBy]);

  useLayoutEffect(() => {
    if (appliedValue.current === value) return;
    replacing.current = true;
    try {
      const blocks = value ? editor.tryParseMarkdownToBlocks(value) : [];
      editor.transact(() => {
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
  }, [editor, value]);

  function publish() {
    if (replacing.current || disabled) return;
    // BlockNote 0.41 exports synchronously: no pending promise can restore an old
    // document after an external reset, retry, or owner-scope unmount.
    const markdown = editor.blocksToMarkdownLossy(editor.document);
    appliedValue.current = markdown;
    onChange(markdown);
    refreshSelection(current => current + 1);
  }
  function active(kind: Format) {
    if (kind === 'bold' || kind === 'italic' || kind === 'code') return !!editor.getActiveStyles()[kind];
    return selectedBlocks().every(block => kind === 'heading'
      ? block.type === 'heading' && block.props.level === 2
      : block.type === kind);
  }
  function selectedBlocks() {
    return editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
  }

  function format(kind: Format) {
    if (disabled) return;

    editor.transact(tr => {
      if (toolbarSelection.current) tr.setSelection(toolbarSelection.current.resolve(tr.doc));
      if (kind === 'bold' || kind === 'italic' || kind === 'code') {
        editor.toggleStyles({ [kind]: true });
        return;
      }
      const blocks = selectedBlocks();
      const toggleOff = active(kind);
      // BlockNote's block selection API omits text offsets and selection direction.
      // Map the exact ProseMirror bookmark through the single formatting transaction.
      const selection = tr.selection.getBookmark();
      const mappingStart = tr.mapping.maps.length;
      for (const block of blocks) {
        if (toggleOff) editor.updateBlock(block, { type: 'paragraph' });
        else if (kind === 'heading') editor.updateBlock(block, { type: 'heading', props: { level: 2 } });
        else editor.updateBlock(block, { type: kind });
      }
      tr.setSelection(selection.map(tr.mapping.slice(mappingStart)).resolve(tr.doc));
    });
    toolbarSelection.current = null;
    editor.focus();

    refreshSelection(current => current + 1);
  }

  return (
    <div className="scan-chat-editor" data-disabled={disabled || undefined}
      onDropCapture={event => event.preventDefault()}
      onKeyDownCapture={event => {
        if (onSubmit && event.key === 'Enter' && !event.altKey && !event.ctrlKey && !event.metaKey
          && !event.defaultPrevented && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229
          && event.target instanceof Node && editor.domElement?.contains(event.target)) {
          if (!event.shiftKey) {
            // Claim before BlockNote splits a paragraph/list/code block or a form can submit.
            event.preventDefault();
            event.stopPropagation();
            if (!disabled && !event.repeat) onSubmit();
            return;
          }
          if (!disabled && editor.getTextCursorPosition().block.type === 'codeBlock') {
            // BlockNote normally exits code on Shift+Enter; chat uses it for a literal newline.
            event.preventDefault();
            event.stopPropagation();
            editor.transact(tr => { tr.insertText('\n'); });
            return;
          }
        }
        if (disabled || event.nativeEvent.isComposing || !(event.target instanceof Node)) return;
        if (event.key === 'Escape' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
          && toolbar.current?.contains(event.target)) {
          event.preventDefault();
          event.stopPropagation();
          const selection = toolbarSelection.current;
          if (selection) editor.transact(tr => { tr.setSelection(selection.resolve(tr.doc)); });
          toolbarSelection.current = null;
          editor.domElement?.focus({ preventScroll: true });
        }
      }}
      onBlurCapture={event => {
        if (event.relatedTarget instanceof Node && toolbar.current?.contains(event.relatedTarget)
          && textareaRef.current?.contains(event.target)) {
          toolbarSelection.current = editor.prosemirrorState.selection.getBookmark();
        }
      }}
      onFocusCapture={event => {
        if (textareaRef.current?.contains(event.target)) toolbarSelection.current = null;
      }}
      onMouseDown={event => {
        if (disabled || event.button !== 0 || !(event.target instanceof HTMLElement)
          || event.target.closest('.scan-chat-editor__toolbar, .bn-block-content')) return;
        // Padding outside a text block is still part of the writing surface.
        event.preventDefault();
        toolbarSelection.current = null;
        editor.setTextCursorPosition(editor.document.at(-1)!, 'end');
        editor.focus();
      }}
      onKeyDown={event => {
        // Shift+Enter (and standalone editors) edit without reaching the parent form.
        if (event.key === 'Enter') event.stopPropagation();
        // Tab/Shift+Tab still belong to BlockNote's nesting shortcuts.
        if (!disabled && !event.nativeEvent.isComposing && !event.defaultPrevented
          && event.key === 'F10' && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
          && event.target instanceof Node && editor.domElement?.contains(event.target)) {
          const first = toolbar.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
          if (!first) return;
          event.preventDefault();
          event.stopPropagation();
          const selection = window.getSelection();
          const input = editor.domElement;
          // Native selectionchange can lag behind fast keys. Commit both endpoints before
          // blur bookmarks the model; setTextSelection retains their backward direction too.
          if (selection?.anchorNode?.nodeType === Node.TEXT_NODE && selection.focusNode?.nodeType === Node.TEXT_NODE
            && input?.contains(selection.anchorNode) && input.contains(selection.focusNode)) {
            const view = editor.prosemirrorView;
            editor._tiptapEditor.commands.setTextSelection({
              from: view.posAtDOM(selection.anchorNode, selection.anchorOffset),
              to: view.posAtDOM(selection.focusNode, selection.focusOffset),
            });
          }
          first.focus({ preventScroll: true });
        }
      }}>
      <div ref={toolbar} className="scan-chat-editor__toolbar" role="group" aria-label="Форматирование Markdown"
        aria-description="Alt+F10 — к форматированию; Escape — обратно к тексту.">
        <div className="scan-chat-editor__tools">
          {tools.map(({ format: kind, label, icon: Icon }) => (
            <button key={kind} type="button" title={label} aria-label={label} aria-pressed={active(kind)} disabled={disabled}
              onMouseDown={event => event.preventDefault()} onClick={() => format(kind)}>
              <Icon size={16} aria-hidden="true" />
            </button>
          ))}
        </div>

      </div>
      <BlockNoteViewRaw editor={editor} theme={theme} onChange={publish}
        onSelectionChange={() => refreshSelection(current => current + 1)}
        formattingToolbar={false} linkToolbar={false} slashMenu={false} sideMenu={false}
        filePanel={false} tableHandles={false} emojiPicker={false} comments={false} />
    </div>
  );
}
