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
type AdapterBlock = { type: string; text?: string; props?: { level?: number } };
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
  prosemirrorState: { selection: { getBookmark: ReturnType<typeof vi.fn> } };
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
          doc: {}, selection: { getBookmark: vi.fn(() => bookmark) },
          mapping: { maps: [], slice: vi.fn(() => 'format mapping') },
          setSelection: vi.fn(),
        };
        const instance: AdapterEditor = {
          document: [{ type: 'paragraph' }],
          isEditable: true,
          getSelection: vi.fn(() => instance.selected ? { blocks: instance.selected } : undefined),
          focus: vi.fn(() => instance.domElement?.focus()),
          setTextCursorPosition: vi.fn(),
          updateBlock: vi.fn((block: AdapterBlock, update: Partial<AdapterBlock>) => Object.assign(block, update)),
          toggleStyles: vi.fn(),
          transact: vi.fn((callback: (tr: typeof transaction) => void) => callback(transaction)),
          prosemirrorState: { selection: { getBookmark: vi.fn(() => bookmark) } },
          tryParseMarkdownToBlocks: vi.fn((text: string) => [{ type: 'paragraph', text }]),
          blocksToMarkdownLossy: vi.fn((blocks: AdapterBlock[]) => blocks.map(block => block.text ?? '').join('\n')),
          replaceBlocks: vi.fn((_old: AdapterBlock[], blocks: AdapterBlock[]) => {
            instance.document = blocks;
            if (instance.domElement) instance.domElement.value = blocks.map(block => block.text ?? '').join('\n');
            // Synchronous replacement notifications must not leak to onChange.
            instance.notify?.();
          }),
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
        return () => { props.editor.notify = undefined; };
      }, [props.editor, props.onChange]);
      return <textarea aria-label="Lifecycle editor adapter" ref={node => { props.editor.domElement = node ?? undefined; }}
        disabled={props.editable === false}
        onChange={event => {
          props.editor.document = [{ type: 'paragraph', text: event.target.value }];
          props.onChange();
        }} />;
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
function input() { return screen.getByRole('textbox', { name: 'Lifecycle editor adapter' }); }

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
  expect(editor.document).toEqual([{ type: 'paragraph' }]);
  expect(onChange).not.toHaveBeenCalled();
});

it('publishes the synchronous document export, accepts its controlled echo and then honors a reset', () => {
  const { rerender, props, onChange } = setup('старый');
  const editor = adapter.editors[0];
  editor.blocksToMarkdownLossy.mockReturnValueOnce('**Экспорт документа**\n');
  fireEvent.change(input(), { target: { value: 'adapter document edit' } });
  expect(editor.blocksToMarkdownLossy).toHaveBeenCalledWith(editor.document);
  expect(onChange).toHaveBeenLastCalledWith('**Экспорт документа**\n');
  const replacements = editor.replaceBlocks.mock.calls.length;
  rerender(<ChatMarkdownComposer {...props} value={'**Экспорт документа**\n'} />);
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
  for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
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
  for (const forbidden of ['<script>пример</script>', 'https://example.test', 'token=synthetic']) {
    expect(validChatText(`**${forbidden}**`)).toBe(false);
    expect(scanChatInputFeedback(`**${forbidden}**`)).toBeTruthy();
  }
});

it('configures a narrow schema, disables links/file drop and omits automatic rich-editor UI', () => {
  setup();
  const options = adapter.options[0];
  const schema = options.schema as { blockSchema: object; styleSchema: object };
  expect(Object.keys(schema.blockSchema).sort()).toEqual(['bulletListItem', 'codeBlock', 'heading', 'numberedListItem', 'paragraph']);
  expect(Object.keys(schema.styleSchema).sort()).toEqual(['bold', 'code', 'italic']);
  expect(options.disableExtensions).toEqual(expect.arrayContaining(['link', 'linkToolbar', 'dropFile']));
  expect(options.domAttributes).toEqual({ editor: { role: 'textbox', 'aria-label': 'Вопрос чату', 'aria-multiline': 'true', 'aria-keyshortcuts': 'Alt+F10' } });
  expect(adapter.views.at(-1)).toEqual(expect.objectContaining({
    formattingToolbar: false, linkToolbar: false, slashMenu: false, sideMenu: false,
    filePanel: false, tableHandles: false, emojiPicker: false, comments: false,
  }));
});

it('routes only clipboard plain text to the adapter and ignores it when editing is disabled', () => {
  setup();
  const paste = adapter.options[0].pasteHandler as (context: {
    event: { preventDefault(): void; clipboardData: { getData(type: string): string } };
    editor: { isEditable: boolean; pasteText(text: string): void };
  }) => boolean;
  const event = { preventDefault: vi.fn(), clipboardData: { getData: vi.fn(() => 'literal text') } };
  const target = { isEditable: true, pasteText: vi.fn() };
  expect(paste({ event, editor: target })).toBe(true);
  expect(event.preventDefault).toHaveBeenCalled();
  expect(event.clipboardData.getData).toHaveBeenCalledExactlyOnceWith('text/plain');
  expect(target.pasteText).toHaveBeenCalledExactlyOnceWith('literal text');
  target.isEditable = false;
  paste({ event, editor: target });
  expect(target.pasteText).toHaveBeenCalledTimes(1);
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
  expect(editor.document).toEqual([{ type: 'paragraph' }]);
  expect(editor.setTextCursorPosition).toHaveBeenLastCalledWith(editor.document[0], 'end');
});

it('formats all selected blocks in one transaction before focusing, and toggles only actual H2', () => {
  setup();
  const editor = adapter.editors[0];
  const blocks: AdapterBlock[] = [
    { type: 'heading', props: { level: 1 }, text: 'H1' },
    { type: 'paragraph', text: 'paragraph' },
    { type: 'heading', props: { level: 2 }, text: 'H2' },
  ];
  editor.selected = blocks;
  const heading = screen.getByRole('button', { name: 'Заголовок' });
  editor.transact.mockClear();
  fireEvent.click(heading);
  expect(editor.transact).toHaveBeenCalledTimes(1);
  expect(editor.updateBlock.mock.calls).toEqual(blocks.map(block => [block, { type: 'heading', props: { level: 2 } }]));
  expect(blocks.map(block => block.text)).toEqual(['H1', 'paragraph', 'H2']);
  expect(heading).toHaveAttribute('aria-pressed', 'true');
  expect(editor.updateBlock.mock.invocationCallOrder.at(-1)).toBeLessThan(editor.focus.mock.invocationCallOrder[0]);
  editor.updateBlock.mockClear();
  fireEvent.click(heading);
  expect(editor.updateBlock.mock.calls).toEqual(blocks.map(block => [block, { type: 'paragraph' }]));
  expect(heading).toHaveAttribute('aria-pressed', 'false');
});

it('treats H1 at the caret as inactive H2 and converts it rather than clearing it', () => {
  setup();
  const editor = adapter.editors[0];
  editor.document[0] = { type: 'heading', props: { level: 1 }, text: 'heading one' };
  fireEvent.click(screen.getByRole('button', { name: 'Заголовок' }));
  expect(editor.updateBlock).toHaveBeenCalledExactlyOnceWith(editor.document[0], { type: 'heading', props: { level: 2 } });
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

it.each(['paragraph', 'bulletListItem', 'numberedListItem', 'codeBlock'] as const)('routes Enter in %s to the optional submit callback without editing or native form submission', type => {
  const onSubmit = vi.fn();
  const nativeSubmit = vi.fn();
  const onChange = vi.fn();
  render(<form onSubmit={event => { event.preventDefault(); nativeSubmit(); }}>
    <ChatMarkdownComposer value="Retained question" onChange={onChange} textareaRef={createRef<HTMLElement>()} onSubmit={onSubmit} />
  </form>);
  adapter.editors[0].document[0].type = type;
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  fireEvent(input(), event);
  expect(event.defaultPrevented).toBe(true);
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(nativeSubmit).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
  expect(input()).toHaveValue('Retained question');
});

it.each([
  { key: 'Enter', shiftKey: true },
  { key: 'Enter', isComposing: true },
  { key: 'Enter', keyCode: 229 },
  { key: 'b', ctrlKey: true },
  { key: 'i', metaKey: true },
])('keeps newline, IME and formatting input with the editor: %j', init => {
  const onSubmit = vi.fn();
  render(<ChatMarkdownComposer value="Draft" onChange={vi.fn()} textareaRef={createRef<HTMLElement>()} onSubmit={onSubmit} />);
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  fireEvent(input(), event);
  expect(event.defaultPrevented).toBe(false);
  expect(onSubmit).not.toHaveBeenCalled();
});

it('prevents held Enter from dispatching a second submit or becoming a newline', () => {
  const onSubmit = vi.fn();
  render(<ChatMarkdownComposer value="Draft" onChange={vi.fn()} textareaRef={createRef<HTMLElement>()} onSubmit={onSubmit} />);
  fireEvent.keyDown(input(), { key: 'Enter' });
  const repeated = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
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
  render(<ChatMarkdownComposer value="sample()" onChange={vi.fn()} textareaRef={createRef<HTMLElement>()} onSubmit={onSubmit} />);
  const editor = adapter.editors[0];
  editor.document[0].type = 'codeBlock';
  const insertText = vi.fn();
  editor.transact.mockImplementationOnce(callback => callback({ insertText }));
  const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true });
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
