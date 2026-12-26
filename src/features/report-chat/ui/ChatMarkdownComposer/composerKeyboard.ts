import type { KeyboardEvent, RefObject } from 'react';
import { restoreBookmark } from './composerFormatting';
import type { ChatComposerProps, ChatEditor, EditorBookmark } from './useChatEditor';

type KeyEvent = KeyboardEvent<HTMLDivElement>;

function claim(event: KeyEvent) {
  event.preventDefault();
  event.stopPropagation();
}

function targetsEditor(editor: ChatEditor, event: KeyEvent) {
  return event.target instanceof Node && editor.domElement?.contains(event.target);
}

function isEditorEnter(editor: ChatEditor, event: KeyEvent) {
  return (
    event.key === 'Enter' &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.defaultPrevented &&
    !event.nativeEvent.isComposing &&
    event.nativeEvent.keyCode !== 229 &&
    targetsEditor(editor, event)
  );
}

function commitNativeSelection(editor: ChatEditor) {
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
}

export function composerKeyboard(
  editor: ChatEditor,
  { disabled, onSubmit }: Pick<ChatComposerProps, 'disabled' | 'onSubmit'>,
  toolbar: RefObject<HTMLDivElement | null>,
  toolbarSelection: RefObject<EditorBookmark | null>,
) {
  function onKeyDownCapture(event: KeyEvent) {
    if (onSubmit && isEditorEnter(editor, event)) {
      if (!event.shiftKey) {
        // Claim before BlockNote splits a paragraph/list/code block or a form can submit.
        claim(event);

        if (!disabled && !event.repeat) {
          onSubmit();
        }

        return;
      }

      if (!disabled && editor.getTextCursorPosition().block.type === 'codeBlock') {
        // BlockNote normally exits code on Shift+Enter; chat uses it for a literal newline.
        claim(event);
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
      claim(event);
      restoreBookmark(editor, toolbarSelection.current);
      toolbarSelection.current = null;
      editor.domElement?.focus({ preventScroll: true });
    }
  }

  function onKeyDown(event: KeyEvent) {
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
      targetsEditor(editor, event)
    ) {
      const first = toolbar.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');

      if (!first) {
        return;
      }

      claim(event);
      commitNativeSelection(editor);
      first.focus({ preventScroll: true });
    }
  }

  return { onKeyDownCapture, onKeyDown };
}
