import '@testing-library/jest-dom/vitest';
import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatMarkdownComposer } from '@/features/report-chat/ui/ChatMarkdownComposer/ChatMarkdownComposer';
import { scanChatInputFeedback } from '@/features/report-chat/model/scanChatInputFeedback';
import { validChatText } from '@/shared/api/scans/llmChatContract';

// Lifecycle and command-routing tests ONLY. The BlockNote surface below is an explicit
// test adapter, not WYSIWYG proof. Real input rules, DOM rendering, selection and
// browser security are qualified by BlockNoteChatComposer.test.tsx / Chromium.
type AdapterBlock = {
  type: string;
  content: { type: 'text'; text: string }[];
  children: AdapterBlock[];
  props?: { level?: number };
};
type AdapterDocument = { snapshot: string; textContent: string; eq(other: AdapterDocument): boolean };

function makeBlock(type = 'paragraph', text = '', props?: AdapterBlock['props']): AdapterBlock {
  return { type, content: text ? [{ type: 'text', text }] : [], children: [], ...(props ? { props } : {}) };
}

function blockText(block: AdapterBlock) {
  return block.content.map(({ text }) => text).join('');
}

type AdapterEditor = {
  document: AdapterBlock[];
  domElement?: HTMLTextAreaElement;
  isEditable: boolean;
  selected?: AdapterBlock[];
  getSelection: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
  setTextCursorPosition: ReturnType<typeof vi.fn>;
  updateBlock: ReturnType<typeof vi.fn>;
  toggleStyles: ReturnType<typeof vi.fn>;
  transact: ReturnType<typeof vi.fn>;
  prosemirrorState: { doc: AdapterDocument; selection: { getBookmark: ReturnType<typeof vi.fn> } };
  notify?: () => void;
  replaceBlocks: ReturnType<typeof vi.fn>;
  tryParseMarkdownToBlocks: ReturnType<typeof vi.fn>;
  blocksToMarkdownLossy: ReturnType<typeof vi.fn>;
};
const adapter = vi.hoisted(() => ({
  editors: [] as AdapterEditor[],
  options: [] as Record<string, unknown>[],
  views: [] as Record<string, unknown>[],
}));
vi.mock('@blocknote/react', async () => {
  const React = await import('react');

  return {
    useCreateBlockNote(options: Record<string, unknown>) {
      const [editor] = React.useState(() => {
        const bookmark = { resolve: vi.fn(() => 'retained selection'), map: vi.fn() };
        bookmark.map.mockReturnValue(bookmark);
        const transaction = {
          get doc(): AdapterDocument {
            return instance.prosemirrorState.doc;
          },
          selection: { getBookmark: vi.fn(() => bookmark) },
          mapping: { maps: [], slice: vi.fn(() => 'format mapping') },
          setSelection: vi.fn(),
          setMeta: vi.fn(),
        };
        const instance: AdapterEditor = {
          document: [makeBlock()],
          isEditable: true,
          getSelection: vi.fn(() => (instance.selected ? { blocks: instance.selected } : undefined)),
          focus: vi.fn(() => instance.domElement?.focus()),
          setTextCursorPosition: vi.fn(),
          updateBlock: vi.fn((block: AdapterBlock, update: Partial<AdapterBlock>) => {
            // BlockNote can notify during the toolbar transaction, before the document is committed.
            instance.notify?.();
            Object.assign(block, update);
          }),
          toggleStyles: vi.fn(),
          transact: vi.fn((callback: (tr: typeof transaction) => void) => callback(transaction)),
          prosemirrorState: {
            get doc() {
              const snapshot = JSON.stringify(instance.document);

              return {
                snapshot,
                textContent: instance.document.map(blockText).join(''),
                eq: (other: AdapterDocument) => snapshot === other.snapshot,
              };
            },
            selection: { getBookmark: vi.fn(() => bookmark) },
          },
          tryParseMarkdownToBlocks: vi.fn((text: string) => [makeBlock('paragraph', text)]),
          blocksToMarkdownLossy: vi.fn((blocks: AdapterBlock[]) => `${blocks.map(blockText).join('\n')}\n`),
          replaceBlocks: vi.fn(
            (_old: AdapterBlock[], blocks: (Partial<AdapterBlock> | { type: string; content: string })[]) => {
              instance.document = blocks.map((block) =>
                typeof block.content === 'string'
                  ? makeBlock(block.type, block.content)
                  : { ...makeBlock(), ...block, content: block.content ?? [] },
              );

              if (instance.domElement) {
                instance.domElement.value = instance.document.map(blockText).join('\n');
              }

              // Synchronous replacement notifications must not leak to onChange.
              instance.notify?.();
            },
          ),
          ...{
            getActiveStyles: () => ({}),
            getTextCursorPosition: () => ({ block: instance.document[0] }),
          },
        };
        adapter.editors.push(instance);
        adapter.options.push(options);

        return instance;
      });

      return editor;
    },
    BlockNoteViewRaw(props: Record<string, unknown> & { editor: AdapterEditor; onChange(): void }) {
      adapter.views.push(props);
      React.useLayoutEffect(() => {
        props.editor.notify = props.onChange;

        return () => {
          props.editor.notify = undefined;
        };
      }, [props.editor, props.onChange]);

      return (
        <textarea
          aria-label="Lifecycle editor adapter"
          ref={(node) => {
            props.editor.domElement = node ?? undefined;
          }}
          disabled={props.editable === false}
          onChange={(event) => {
            props.editor.document = [makeBlock('paragraph', event.target.value)];
            props.onChange();
          }}
        />
      );
    },
  };
});
afterEach(() => {
  cleanup();
  adapter.editors.length = 0;
  adapter.options.length = 0;
  adapter.views.length = 0;
});
function setup(value = '') {
  const onChange = vi.fn();
  const textareaRef = createRef<HTMLElement>();
  const props = { value, onChange, textareaRef };

  return { ...render(<ChatMarkdownComposer {...props} />), props, onChange, textareaRef };
}

function input() {
  return screen.getByRole('textbox', { name: 'Lifecycle editor adapter' });
}

it('imports an external draft exactly once without publishing parser normalization or replacement events', () => {
  const original = '**Сохранённый** вопрос\n\n- пункт\n';
  const { rerender, props, onChange } = setup(original);
  const editor = adapter.editors[0];
  expect(input()).toHaveValue(original);
  expect(editor.tryParseMarkdownToBlocks).toHaveBeenCalledWith(original);
  expect(onChange).not.toHaveBeenCalled();
  rerender(<ChatMarkdownComposer {...props} />);
  expect(editor.replaceBlocks).toHaveBeenCalledTimes(1);
  rerender(<ChatMarkdownComposer {...props} value="## Повторная проверка" />);
  expect(input()).toHaveValue('## Повторная проверка');
  expect(onChange).not.toHaveBeenCalled();
  rerender(<ChatMarkdownComposer {...props} value="" />);
  expect(input()).toHaveValue('');
  expect(editor.document).toEqual([makeBlock()]);
  expect(onChange).not.toHaveBeenCalled();
});

it('drops only the serializer newline, accepts the controlled echo and honors a reset', () => {
  const { rerender, props, onChange } = setup('старый');
  const editor = adapter.editors[0];
  const markdown = '**Экспорт документа**\n\n- пункт';
  editor.blocksToMarkdownLossy.mockReturnValueOnce(`${markdown}\n`);
  fireEvent.change(input(), { target: { value: 'adapter document edit' } });
  expect(editor.blocksToMarkdownLossy).toHaveBeenCalledWith(editor.document);
  expect(onChange).toHaveBeenLastCalledWith(markdown);
  const replacements = editor.replaceBlocks.mock.calls.length;
  rerender(<ChatMarkdownComposer {...props} value={markdown} />);
  expect(editor.replaceBlocks).toHaveBeenCalledTimes(replacements);
  rerender(<ChatMarkdownComposer {...props} value="" />);
  expect(input()).toHaveValue('');
  expect(onChange).toHaveBeenCalledTimes(1);
});

it('assigns and clears the actual editor focus ref and updates disabled/validation attributes', () => {
  const { rerender, props, textareaRef, onChange, unmount } = setup('вопрос');
  expect(textareaRef.current).toBe(input());
  rerender(<ChatMarkdownComposer {...props} disabled invalid describedBy="feedback" />);
  expect(adapter.editors[0].isEditable).toBe(false);
  expect(input()).toHaveAttribute('aria-disabled', 'true');
  expect(input()).toHaveAttribute('aria-invalid', 'true');
  expect(input()).toHaveAttribute('aria-describedby', 'feedback');
  for (const button of screen.getAllByRole('button')) {
    expect(button).toBeDisabled();
  }
  // Even an adapter notification while disabled must not publish a draft.
  fireEvent.change(input(), { target: { value: 'ignored disabled notification' } });
  expect(onChange).not.toHaveBeenCalled();
  rerender(<ChatMarkdownComposer {...props} disabled={false} invalid={false} />);
  expect(adapter.editors[0].isEditable).toBe(true);
  expect(input()).toHaveAttribute('aria-invalid', 'false');
  expect(input()).not.toHaveAttribute('aria-describedby');
  unmount();
  expect(textareaRef.current).toBeNull();
});

it('isolates owner remounts and detaches old adapter subscriptions', () => {
  const { unmount, textareaRef } = setup('старый владелец');
  const previous = adapter.editors[0];
  unmount();
  expect(previous.notify).toBeUndefined();
  expect(textareaRef.current).toBeNull();
  const next = setup('новый владелец');
  expect(adapter.editors[1]).not.toBe(previous);
  expect(input()).toHaveValue('новый владелец');
  expect(next.onChange).not.toHaveBeenCalled();
});

it('retains over-limit external drafts and leaves UTF-8/forbidden-input enforcement to existing validators', () => {
  const draft = 'я '.repeat(683);
  setup(draft);
  expect(input()).toHaveValue(draft);
  expect(new TextEncoder().encode(draft).length).toBe(2049);
  expect(validChatText(draft)).toBe(false);
  expect(scanChatInputFeedback(draft)).toBeTruthy();
  expect(validChatText('я '.repeat(682) + 'я')).toBe(true);
  expect(scanChatInputFeedback('**https://example.test**')).toBeNull();
  for (const forbidden of ['<script>пример</script>', 'file://example.test', 'token=synthetic']) {
    expect(validChatText(`**${forbidden}**`)).toBe(false);
    expect(scanChatInputFeedback(`**${forbidden}**`)).toBeTruthy();
  }
});

it('configures a narrow schema, disables links/file drop and omits automatic rich-editor UI', () => {
  setup();
  const options = adapter.options[0];
  const schema = options.schema as { blockSchema: object; styleSchema: object };
  expect(Object.keys(schema.blockSchema).sort()).toEqual([
    'bulletListItem',
    'codeBlock',
    'heading',
    'numberedListItem',
    'paragraph',
  ]);
  expect(Object.keys(schema.styleSchema).sort()).toEqual(['bold', 'code', 'italic']);
  expect(options.trailingBlock).toBe(false);
  expect(options.disableExtensions).toEqual(expect.arrayContaining(['link', 'linkToolbar', 'dropFile']));
  expect(options.domAttributes).toEqual({
    editor: {
      role: 'textbox',
      'aria-label': 'Вопрос чату',
      'aria-multiline': 'true',
      'aria-keyshortcuts': 'Alt+F10',
    },
  });
  expect(adapter.views.at(-1)).toEqual(
    expect.objectContaining({
      formattingToolbar: false,
      linkToolbar: false,
      slashMenu: false,
      sideMenu: false,
      filePanel: false,
      tableHandles: false,
      emojiPicker: false,
      comments: false,
    }),
  );
});

it('routes only clipboard plain text to the adapter and ignores it when editing is disabled', () => {
  setup();
  const paste = adapter.options[0].pasteHandler as (context: {
    event: { preventDefault(): void; clipboardData: { getData(type: string): string } };
    editor: {
      isEditable: boolean;
      insertInlineContent: ReturnType<typeof vi.fn>;
      getTextCursorPosition(): { block: AdapterBlock };
    };
  }) => boolean;
  const event = { preventDefault: vi.fn(), clipboardData: { getData: vi.fn(() => 'literal text') } };
  const target = {
    isEditable: true,
    insertInlineContent: vi.fn(),
    getTextCursorPosition: () => ({ block: makeBlock() }),
  };
  expect(paste({ event, editor: target })).toBe(true);
  expect(event.preventDefault).toHaveBeenCalled();
  expect(event.clipboardData.getData).toHaveBeenCalledExactlyOnceWith('text/plain');
  expect(target.insertInlineContent).toHaveBeenCalledExactlyOnceWith(['literal text'], {
    updateSelection: true,
  });
  target.isEditable = false;
  paste({ event, editor: target });
  expect(target.insertInlineContent).toHaveBeenCalledTimes(1);
});

it('preserves the mounted document and undo history through a rejected send', () => {
  const { props, rerender } = setup('Версия nginx');
  const editor = adapter.editors[0];
  rerender(<ChatMarkdownComposer {...props} sending disabled value="" />);
  rerender(<ChatMarkdownComposer {...props} />);
  expect(editor.replaceBlocks).toHaveBeenCalledTimes(1);
  expect(input()).toHaveValue('Версия nginx');
});

it.each([
  ['```text\nFROM nginx\nRUN nginx -v\n```', 'codeBlock', 'FROM nginx\nRUN nginx -v'],
  [
    'Проверь [инструкцию](https://example.org/guide)',
    'paragraph',
    'Проверь [инструкцию](https://example.org/guide)',
  ],
  ['Проверить __init__.py', 'paragraph', 'Проверить __init__.py'],
])('imports the complete saved question %s for editing', (value, type, text) => {
  const { onChange } = setup(value);
  const editor = adapter.editors[0];
  expect(editor.document[0].type).toBe(type);
  expect(blockText(editor.document[0])).toBe(text);
  expect(onChange).not.toHaveBeenCalled();
});

it('does not publish an empty heading as a question', () => {
  const { onChange } = setup();
  adapter.editors[0].blocksToMarkdownLossy.mockReturnValue('##\n');
  fireEvent.click(screen.getByRole('button', { name: 'Заголовок' }));
  expect(onChange).not.toHaveBeenCalled();
});

it('counts visible letters at the end of formatted questions against the original byte limit', () => {
  const text = 'почему '.repeat(156) + 'проверить';
  expect(scanChatInputFeedback(`**${text}**`, text)).toContain('Уберите 1 символ с конца');
  expect(scanChatInputFeedback(`**${text.slice(0, -1)}**`)).toBeNull();
});

it('sets the external replacement caret at the end without stealing focus or publishing', () => {
  const { rerender, props, onChange } = setup('original');
  const editor = adapter.editors[0];
  expect(editor.setTextCursorPosition).toHaveBeenLastCalledWith(editor.document.at(-1), 'end');
  rerender(<ChatMarkdownComposer {...props} value="## Exact retained retry draft" />);
  expect(editor.setTextCursorPosition).toHaveBeenLastCalledWith(editor.document.at(-1), 'end');
  expect(editor.focus).not.toHaveBeenCalled();
  expect(input()).not.toHaveFocus();
  expect(onChange).not.toHaveBeenCalled();
  rerender(<ChatMarkdownComposer {...props} value="" />);
  expect(editor.document).toEqual([makeBlock()]);
  expect(editor.setTextCursorPosition).toHaveBeenLastCalledWith(editor.document[0], 'end');
});

it('formats selected text blocks in one transaction, publishes committed Markdown and toggles only actual H2', () => {
  const { onChange } = setup();
  const editor = adapter.editors[0];
  const blocks = [
    makeBlock('heading', 'H1', { level: 1 }),
    makeBlock('paragraph', 'paragraph'),
    makeBlock('heading', 'H2', { level: 2 }),
  ];
  const blank = makeBlock();
  editor.document = [...blocks, blank];
  editor.selected = editor.document;
  editor.blocksToMarkdownLossy.mockReturnValueOnce('## H1\n\n## paragraph\n\n## H2\n');
  const heading = screen.getByRole('button', { name: 'Заголовок' });
  editor.transact.mockClear();
  fireEvent.click(heading);
  expect(editor.transact).toHaveBeenCalledTimes(1);
  expect(editor.updateBlock.mock.calls).toEqual(
    blocks.map((block) => [block, { type: 'heading', props: { level: 2 } }]),
  );
  expect(blocks.map(blockText)).toEqual(['H1', 'paragraph', 'H2']);
  expect(blank).toEqual(makeBlock());
  expect(editor.blocksToMarkdownLossy).toHaveBeenCalledExactlyOnceWith(editor.document);
  expect(onChange).toHaveBeenCalledExactlyOnceWith('## H1\n\n## paragraph\n\n## H2');
  expect(heading).toHaveAttribute('aria-pressed', 'true');
  expect(editor.updateBlock.mock.invocationCallOrder.at(-1)).toBeLessThan(
    editor.focus.mock.invocationCallOrder[0],
  );
  editor.updateBlock.mockClear();
  fireEvent.click(heading);
  expect(editor.updateBlock.mock.calls).toEqual(blocks.map((block) => [block, { type: 'paragraph' }]));
  expect(heading).toHaveAttribute('aria-pressed', 'false');
});

it('treats H1 at the caret as inactive H2 and converts it rather than clearing it', () => {
  setup();
  const editor = adapter.editors[0];
  editor.document[0] = makeBlock('heading', 'heading one', { level: 1 });
  fireEvent.click(screen.getByRole('button', { name: 'Заголовок' }));
  expect(editor.updateBlock).toHaveBeenCalledExactlyOnceWith(editor.document[0], {
    type: 'heading',
    props: { level: 2 },
  });
});

it('routes blank surface clicks to the final caret but leaves toolbar and text clicks alone', () => {
  setup();
  const editor = adapter.editors[0];
  editor.setTextCursorPosition.mockClear();
  fireEvent.mouseDown(input().closest('.scan-chat-editor')!);
  expect(editor.setTextCursorPosition).toHaveBeenCalledExactlyOnceWith(editor.document.at(-1), 'end');
  expect(editor.focus).toHaveBeenCalledTimes(1);
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Заголовок' }));
  expect(editor.setTextCursorPosition).toHaveBeenCalledTimes(1);
});

it('retains a bookmark when keyboard focus leaves the editor for the toolbar', () => {
  setup();
  const editor = adapter.editors[0];
  const heading = screen.getByRole('button', { name: 'Заголовок' });
  fireEvent.blur(input(), { relatedTarget: heading });
  expect(editor.prosemirrorState.selection.getBookmark).toHaveBeenCalledTimes(1);
  const bookmark = editor.prosemirrorState.selection.getBookmark.mock.results[0].value;
  fireEvent.click(heading);
  expect(bookmark.resolve).toHaveBeenCalled();
  expect(bookmark.map).toHaveBeenCalledWith('format mapping');
  expect(editor.focus).toHaveBeenCalledTimes(1);
});

it('finishes restoring the selection before toggling bold and returns from the toolbar with Escape', () => {
  const { onChange } = setup('alpha beta gamma');
  const editor = adapter.editors[0];
  const bold = screen.getByRole('button', { name: 'Жирный текст' });
  input().focus();
  bold.focus();
  const bookmark = editor.prosemirrorState.selection.getBookmark.mock.results[0].value;
  editor.toggleStyles.mockImplementation(() => {
    expect(bookmark.resolve).toHaveBeenCalled();
    expect(editor.transact.mock.results.at(-1)?.type).toBe('return');
    editor.document = [makeBlock('paragraph', 'alpha **beta** gamma')];
    editor.notify?.();
  });
  fireEvent.click(bold);
  expect(onChange).toHaveBeenCalledExactlyOnceWith('alpha **beta** gamma');
  expect(bold).toHaveFocus();
  fireEvent.keyDown(bold, { key: 'Escape' });
  expect(input()).toHaveFocus();
});

it.each(['paragraph', 'bulletListItem', 'numberedListItem', 'codeBlock'] as const)(
  'routes Enter in %s to the optional submit callback without editing or native form submission',
  (type) => {
    const onSubmit = vi.fn();
    const nativeSubmit = vi.fn();
    const onChange = vi.fn();
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          nativeSubmit();
        }}
      >
        <ChatMarkdownComposer
          value="Retained question"
          onChange={onChange}
          textareaRef={createRef<HTMLElement>()}
          onSubmit={onSubmit}
        />
      </form>,
    );
    adapter.editors[0].document[0].type = type;
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    fireEvent(input(), event);
    expect(event.defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(nativeSubmit).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(input()).toHaveValue('Retained question');
  },
);

it.each([
  { key: 'Enter', shiftKey: true },
  { key: 'Enter', isComposing: true },
  { key: 'Enter', keyCode: 229 },
  { key: 'b', ctrlKey: true },
  { key: 'i', metaKey: true },
])('keeps newline, IME and formatting input with the editor: %j', (init) => {
  const onSubmit = vi.fn();
  render(
    <ChatMarkdownComposer
      value="Draft"
      onChange={vi.fn()}
      textareaRef={createRef<HTMLElement>()}
      onSubmit={onSubmit}
    />,
  );
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  fireEvent(input(), event);
  expect(event.defaultPrevented).toBe(false);
  expect(onSubmit).not.toHaveBeenCalled();
});

it('prevents held Enter from dispatching a second submit or becoming a newline', () => {
  const onSubmit = vi.fn();
  render(
    <ChatMarkdownComposer
      value="Draft"
      onChange={vi.fn()}
      textareaRef={createRef<HTMLElement>()}
      onSubmit={onSubmit}
    />,
  );
  fireEvent.keyDown(input(), { key: 'Enter' });
  const repeated = new KeyboardEvent('keydown', {
    key: 'Enter',
    repeat: true,
    bubbles: true,
    cancelable: true,
  });
  fireEvent(input(), repeated);
  expect(repeated.defaultPrevented).toBe(true);
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

it('never submits disabled input and does not take Enter from a formatting button', () => {
  const onSubmit = vi.fn();
  const ref = createRef<HTMLElement>();
  const props = { value: 'Draft', onChange: vi.fn(), textareaRef: ref, onSubmit };
  const view = render(<ChatMarkdownComposer {...props} disabled />);
  fireEvent.keyDown(input(), { key: 'Enter' });
  expect(onSubmit).not.toHaveBeenCalled();
  view.rerender(<ChatMarkdownComposer {...props} />);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Заголовок' }), { key: 'Enter' });
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Заголовок' }));
  expect(adapter.editors[0].updateBlock).toHaveBeenCalledTimes(1);
});

it('inserts a literal code newline for Shift+Enter instead of leaving the block or sending', () => {
  const onSubmit = vi.fn();
  render(
    <ChatMarkdownComposer
      value="sample()"
      onChange={vi.fn()}
      textareaRef={createRef<HTMLElement>()}
      onSubmit={onSubmit}
    />,
  );
  const editor = adapter.editors[0];
  editor.document[0].type = 'codeBlock';
  const insertText = vi.fn();
  editor.transact.mockImplementationOnce((callback) => callback({ insertText }));
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  fireEvent(input(), event);
  expect(event.defaultPrevented).toBe(true);
  expect(insertText).toHaveBeenCalledExactlyOnceWith('\n');
  expect(onSubmit).not.toHaveBeenCalled();
});

it('keeps standalone Enter editing unchanged when no submit callback is supplied', () => {
  setup('Standalone draft');
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  fireEvent(input(), event);
  expect(event.defaultPrevented).toBe(false);
  expect(input()).toHaveValue('Standalone draft');
});
