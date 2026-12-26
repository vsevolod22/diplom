import { useLayoutEffect, useRef, type RefObject } from 'react';
import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';
import { SCAN_CHAT_INPUT_BYTE_LIMIT } from '../../model/scanChatInputFeedback';
import { moveToEnd, type ChatComposerProps, type ChatEditor, type EditorBookmark } from './useChatEditor';

function draftBlocks(editor: ChatEditor, value: string) {
  // The HTML round-trip in BlockNote collapses code whitespace and strips
  // destinations (links are deliberately disabled in this editor).
  const code = /^```([\w+-]*)\n([\s\S]*?)\n```$/u.exec(value);

  if (code && !code[2].includes('\n```')) {
    return [{ type: 'codeBlock' as const, props: { language: code[1] || 'text' }, content: code[2] }];
  }

  if (/\]\(https?:\/\/|__\w+__/iu.test(value)) {
    return [{ type: 'paragraph' as const, content: value }];
  }

  return value ? editor.tryParseMarkdownToBlocks(value) : [];
}

function replaceDraft(editor: ChatEditor, value: string) {
  const blocks = draftBlocks(editor, value);
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false);
    editor.replaceBlocks(editor.document, blocks.length ? blocks : [{ type: 'paragraph' }]);
    moveToEnd(editor);
  });
}

export function useComposerDraft(
  editor: ChatEditor,
  {
    value,
    onChange,
    disabled,
    sending,
  }: Pick<ChatComposerProps, 'value' | 'onChange' | 'disabled' | 'sending'>,
  toolbarSelection: RefObject<EditorBookmark | null>,
  formatting: RefObject<boolean>,
) {
  const appliedValue = useRef<string | null>(null);
  const replacing = useRef(false);

  useLayoutEffect(() => {
    // Keep the locked editor and its undo history intact during the request.
    if (sending || appliedValue.current === value) {
      return;
    }

    replacing.current = true;
    try {
      replaceDraft(editor, value);
      toolbarSelection.current = null;
      // Keep the exact supplied draft until the user actually edits it. In particular,
      // retry preparation must not rewrite or truncate the server's saved question.
      appliedValue.current = value;
    } finally {
      replacing.current = false;
    }
  }, [editor, sending, value, toolbarSelection]);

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

  return publish;
}
