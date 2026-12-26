import { useRef, useState } from 'react';
import { useTheme } from '@/shared/hooks/useTheme';
import { useChatEditor, type ChatComposerProps, type EditorBookmark } from './useChatEditor';
import { BlockNoteViewRaw } from '@blocknote/react';
import { useComposerDraft } from './useComposerDraft';
import { toggleFormat, type Format } from './composerFormatting';
import { composerKeyboard } from './composerKeyboard';
import { composerSurface } from './composerSurface';
import { ComposerToolbar } from './ComposerToolbar/ComposerToolbar';
import '@blocknote/react/style.css';
import './chat-markdown-composer.css';

export type { ChatComposerProps } from './useChatEditor';

export function ChatMarkdownComposer(props: ChatComposerProps) {
  const { disabled, sending } = props;
  const theme = useTheme();
  const editor = useChatEditor(props);
  const formatting = useRef(false);
  const toolbarSelection = useRef<EditorBookmark | null>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [, refreshSelection] = useState(0);
  const publish = useComposerDraft(editor, props, toolbarSelection, formatting);
  const surface = composerSurface(editor, props, toolbar, toolbarSelection);
  const keyboard = composerKeyboard(editor, props, toolbar, toolbarSelection);

  function selectionChanged() {
    refreshSelection((current) => current + 1);
  }

  function format(kind: Format) {
    if (disabled) {
      return;
    }

    const fromToolbar = toolbar.current?.contains(document.activeElement);
    const before = editor.prosemirrorState.doc;
    formatting.current = true;
    try {
      toggleFormat(editor, kind, toolbarSelection.current);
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

    selectionChanged();
  }

  return (
    <div
      className="scan-chat-editor"
      data-disabled={disabled || undefined}
      data-sending={sending || undefined}
      onCopyCapture={surface.copySelection}
      onCutCapture={surface.copySelection}
      onDropCapture={(event) => event.preventDefault()}
      onKeyDownCapture={keyboard.onKeyDownCapture}
      onBlurCapture={surface.onBlurCapture}
      onFocusCapture={surface.onFocusCapture}
      onMouseDown={surface.onMouseDown}
      onKeyDown={keyboard.onKeyDown}
    >
      <ComposerToolbar toolbar={toolbar} editor={editor} disabled={disabled} format={format} />
      <BlockNoteViewRaw
        editor={editor}
        theme={theme}
        onChange={publish}
        onSelectionChange={selectionChanged}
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
