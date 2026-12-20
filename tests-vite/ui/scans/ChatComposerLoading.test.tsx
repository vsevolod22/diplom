import '@testing-library/jest-dom/vitest';
import { createRef } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatComposer } from '@/features/report-chat/ui/ChatComposer/ChatComposer';

const editorChunk = vi.hoisted(() => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { ready, release };
});

vi.mock('@/features/report-chat/ui/ChatMarkdownComposer/ChatMarkdownComposer', async () => {
  await editorChunk.ready;

  return {
    ChatMarkdownComposer: ({ value }: { value: string }) => <textarea defaultValue={value} />,
  };
});

afterEach(cleanup);

it('reveals the submit control only together with the editable template', async () => {
  const textareaRef = createRef<HTMLElement>();
  const composer = (value: string) => (
    <ChatComposer value={value} textareaRef={textareaRef} onChange={vi.fn()}>
      <button type="submit" disabled={!value}>
        Отправить вопрос
      </button>
    </ChatComposer>
  );
  const view = render(composer(''));
  view.rerender(composer('Проверить обновление пакета'));
  expect(screen.getByRole('status', { name: 'Загрузка редактора' })).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  await act(async () => editorChunk.release());
  expect(await screen.findByRole('textbox')).toHaveValue('Проверить обновление пакета');
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeEnabled();
});
