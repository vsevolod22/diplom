import type { ClipboardEvent, FocusEvent, MouseEvent, RefObject } from 'react';
import { moveToEnd, type ChatEditor, type ChatComposerProps, type EditorBookmark } from './useChatEditor';

function selectedCodeText({ doc, selection }: ChatEditor['prosemirrorState']) {
  if (selection.empty) {
    return null;
  }

  let includesCode = false;
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.type.name === 'codeBlock') {
      includesCode = true;
    }

    return !includesCode;
  });

  return includesCode ? doc.textBetween(selection.from, selection.to, '\n', '\n') : null;
}

export function composerSurface(
  editor: ChatEditor,
  { textareaRef, disabled }: Pick<ChatComposerProps, 'textareaRef' | 'disabled'>,
  toolbar: RefObject<HTMLDivElement | null>,
  toolbarSelection: RefObject<EditorBookmark | null>,
) {
  function copySelection(event: ClipboardEvent<HTMLDivElement>) {
    const input = textareaRef.current;

    if (!input?.contains(event.target as Node) || (event.type === 'cut' && disabled)) {
      return;
    }

    const text = selectedCodeText(editor.prosemirrorState);

    if (text === null) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.clipboardData.setData('text/plain', text);

    if (event.type === 'cut') {
      editor.transact((tr) => {
        tr.deleteSelection().scrollIntoView();
      });
    }
  }

  function onBlurCapture(event: FocusEvent<HTMLDivElement>) {
    if (
      event.relatedTarget instanceof Node &&
      toolbar.current?.contains(event.relatedTarget) &&
      textareaRef.current?.contains(event.target)
    ) {
      toolbarSelection.current = editor.prosemirrorState.selection.getBookmark();
    }
  }

  function onFocusCapture(event: FocusEvent<HTMLDivElement>) {
    if (textareaRef.current?.contains(event.target)) {
      toolbarSelection.current = null;
    }

    if (toolbar.current?.contains(event.target)) {
      event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  function onMouseDown(event: MouseEvent<HTMLDivElement>) {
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
    moveToEnd(editor);
    editor.focus();
  }

  return { copySelection, onBlurCapture, onFocusCapture, onMouseDown };
}
