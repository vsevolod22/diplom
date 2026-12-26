import type { ChatEditor, EditorBookmark } from './useChatEditor';

type InlineFormat = 'bold' | 'italic' | 'code';
type BlockFormat = 'heading' | 'bulletListItem' | 'numberedListItem' | 'codeBlock';
export type Format = InlineFormat | BlockFormat;

function isInline(kind: Format): kind is InlineFormat {
  return kind === 'bold' || kind === 'italic' || kind === 'code';
}

function selectedBlocks(editor: ChatEditor) {
  const blocks = editor.getSelection()?.blocks;
  const populated = blocks?.filter((block) => (block.content?.length ?? 0) > 0 || block.children.length > 0);

  return populated?.length ? populated : [editor.getTextCursorPosition().block];
}

function allFormatted(blocks: ReturnType<typeof selectedBlocks>, kind: BlockFormat) {
  return blocks.every((block) =>
    kind === 'heading' ? block.type === 'heading' && block.props.level === 2 : block.type === kind,
  );
}

export function readActiveFormats(editor: ChatEditor) {
  // Each selection read opens a BlockNote transaction. Share the snapshot only
  // within this render; a command must read again after restoring its bookmark.
  const styles = editor.getActiveStyles();
  const blocks = selectedBlocks(editor);

  return (kind: Format) => (isInline(kind) ? !!styles[kind] : allFormatted(blocks, kind));
}

export function restoreBookmark(editor: ChatEditor, bookmark: EditorBookmark | null) {
  if (bookmark) {
    editor.transact((tr) => {
      tr.setSelection(bookmark.resolve(tr.doc));
    });
  }
}

export function toggleFormat(editor: ChatEditor, kind: Format, bookmark: EditorBookmark | null) {
  if (isInline(kind)) {
    // toggleStyles dispatches its own Tiptap transaction. Finish restoring
    // the bookmark before it runs, otherwise the outer transaction is stale.
    restoreBookmark(editor, bookmark);
    editor.toggleStyles({ [kind]: true });

    return;
  }

  editor.transact((tr) => {
    if (bookmark) {
      tr.setSelection(bookmark.resolve(tr.doc));
    }

    const blocks = selectedBlocks(editor);
    const toggleOff = allFormatted(blocks, kind);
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
