import '@testing-library/jest-dom/vitest';
import { createRef } from 'react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatWidget, type ScanChatWidgetControl } from '@/features/report-chat';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { chatApi, sourceTransport, status } from './llmChatFixtures';

// These are widget/transport lifecycle tests, NOT BlockNote rendering tests.
// The explicit lightweight textarea adapter supplies controlled Markdown and focus
// only; real contenteditable behavior is covered by BlockNoteChatComposer.test.tsx.
vi.mock('@/features/report-chat/ui/ChatMarkdownComposer/ChatMarkdownComposer', () => ({
  ChatMarkdownComposer: (props: {
    value: string;
    onChange(value: string): void;
    textareaRef: import('react').RefObject<HTMLElement | null>;
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
  }) => (
    <textarea
      aria-label="Вопрос чату"
      role="textbox"
      value={props.value}
      ref={(node) => {
        props.textareaRef.current = node;
      }}
      // Expose the widget's focus selector without pretending this is a rich editor.
      contentEditable={!props.disabled}
      aria-disabled={!!props.disabled}
      disabled={props.disabled}
      aria-invalid={props.invalid}
      aria-describedby={props.describedBy}
      onChange={(event) => props.onChange(event.target.value)}
    />
  ),
}));

beforeEach(() => transitionScanSession('widget-test', new QueryClient(), true));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mount(fetcher?: typeof fetch, onNavigateSource?: ReportSourceNavigate) {
  const api = chatApi();
  const client = createChatClient(scanSession(), fetcher ?? api.fetcher);
  const transport = sourceTransport();
  const view = render(
    <ScanChatWidget
      status={status}
      transport={transport}
      client={client}
      onNavigateSource={onNavigateSource}
    />,
  );

  return { api, client, transport, view };
}

async function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
  );
  expect(screen.queryByRole('button', { name: 'Обновить историю' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Отменить обновление|Остановить/ })).toBeNull();

  return screen.findByRole('textbox', { name: 'Вопрос чату' });
}

async function citationLink() {
  const sources = await screen.findByLabelText('Источники ответа');

  if (!sources.hasAttribute('open')) {
    fireEvent.click(sources.querySelector(':scope > summary')!);
  }

  const item = sources.querySelector<HTMLDetailsElement>('li > details')!;

  if (!item.hasAttribute('open')) {
    fireEvent.click(item.querySelector(':scope > summary')!);
  }

  const link = within(item).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' });
  expect(link).toBeVisible();

  return link;
}

it('preloads the mounted hidden panel with GET only; opening the ready chat performs no extra reads', async () => {
  const { api, transport } = mount();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() =>
    expect(document.getElementById('scan-report-chat')).toHaveAttribute('aria-busy', 'false'),
  );
  expect(await screen.findByLabelText('Вопрос чату')).not.toBeVisible();
  expect(api.requests.filter((request) => request.path.endsWith('/history'))).toHaveLength(1);
  expect(transport.results).toHaveBeenCalledTimes(2);
  expect(api.requests.every((request) => request.init.method === 'GET')).toBe(true);
  const reads = api.requests.length;
  await open();
  expect(api.requests).toHaveLength(reads);
  expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
  await waitFor(() => expect(screen.getByLabelText('Вопрос чату')).toHaveFocus());
  expect(api.requests.length).toBeGreaterThan(0);
  expect(api.requests.every((request) => request.init.method === 'GET')).toBe(true);
});

it('returns to the existing draft when the report link opens an already visible chat', async () => {
  const control = createRef<ScanChatWidgetControl>();
  const api = chatApi();
  render(
    <>
      <a
        href="#scan-report-chat"
        onClick={(event) => {
          event.preventDefault();
          control.current?.open(event.currentTarget);
        }}
      >
        Задать вопрос
      </a>
      <ScanChatWidget
        controlRef={control}
        status={status}
        transport={sourceTransport()}
        client={createChatClient(scanSession(), api.fetcher)}
      />
    </>,
  );
  const input = await open();
  fireEvent.change(input, { target: { value: 'Проверить zlib вручную' } });
  const link = screen.getByRole('link', { name: 'Задать вопрос' });
  const user = userEvent.setup();
  await user.click(link);
  expect(input).toHaveFocus();
  link.focus();
  await user.keyboard('{Enter}');
  expect(input).toBeVisible();
  expect(input).toHaveFocus();
  expect(input).toHaveValue('Проверить zlib вручную');
  expect(api.requests.every((request) => request.init.method === 'GET')).toBe(true);
});

it('minimizes without unmounting or losing draft and reopens without new reads', async () => {
  const { api } = mount();
  const input = await open();
  fireEvent.change(input, { target: { value: '**Проверить** образ' } });
  const reads = api.requests.length;
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(input).toBeInTheDocument();
  expect(input).not.toBeVisible();
  const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
  expect(launcher).toHaveFocus();
  expect(launcher).toHaveTextContent('Открыть чат по отчёту');
  expect(launcher).not.toHaveTextContent('Черновик');
  expect(launcher).toHaveAccessibleDescription('');
  expect(await open()).toBe(input);
  expect(input).toHaveValue('**Проверить** образ');
  expect(screen.queryByText(/Черновик/)).not.toBeInTheDocument();
  expect(api.requests).toHaveLength(reads);
});

it('keeps the internal return-action attribute without a visible draft label when minimized', async () => {
  mount();
  const input = await open();
  fireEvent.change(input, { target: { value: 'Временный черновик' } });
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
  expect(launcher).toHaveAttribute('data-draft');
  expect(launcher).not.toHaveTextContent('Черновик');
  fireEvent.change(input, { target: { value: '   ' } });
  expect(launcher).not.toHaveAttribute('data-draft');
});

it('keeps the open chat and draft when a report export control such as PDF download is clicked outside', async () => {
  mount();
  const input = await open();
  fireEvent.change(input, { target: { value: 'Вопрос перед экспортом' } });
  const pdf = document.createElement('button');
  pdf.type = 'button';
  pdf.textContent = 'Скачать PDF';
  pdf.dataset.reportExport = 'pdf';
  document.body.append(pdf);
  try {
    fireEvent.click(pdf);
    expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
    expect(input).toHaveValue('Вопрос перед экспортом');
    expect(input).toBeVisible();
  } finally {
    pdf.remove();
  }
});

it('keeps outside-click dismissal for ordinary report controls', async () => {
  mount();
  await open();
  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = 'Включить авторазбор';
  document.body.append(action);
  try {
    fireEvent.click(action);
    expect(screen.queryByRole('dialog', { name: 'Ассистент отчёта' })).not.toBeInTheDocument();
  } finally {
    action.remove();
  }
});

it('Escape returns focus to the launcher, and keyboard reopening focuses the composer', async () => {
  mount();
  const user = userEvent.setup();
  await open();
  await waitFor(() => expect(screen.getByLabelText('Вопрос чату')).toHaveFocus());
  await user.keyboard('{Escape}');
  const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
  expect(launcher).toHaveFocus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(screen.getByLabelText('Вопрос чату')).toHaveFocus());
});

it.each(['none', 'focusin', 'pointerdown'])(
  'hands focus to a late-ready editor only without intervening interaction (%s)',
  async (interaction) => {
    const { api } = mount();
    await waitFor(() =>
      expect(document.getElementById('scan-report-chat')).toHaveAttribute('aria-busy', 'false'),
    );
    const editor = await screen.findByLabelText('Вопрос чату');
    editor.setAttribute('aria-disabled', 'true');
    const reads = api.requests.length;

    fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
    const dialog = screen.getByRole('dialog', { name: 'Ассистент отчёта' });
    const minimize = within(dialog).getByRole('button', { name: 'Свернуть чат' });
    expect(dialog).toHaveFocus();

    if (interaction === 'focusin') {
      minimize.focus();
    }

    if (interaction === 'pointerdown') {
      fireEvent.pointerDown(minimize);
    }

    await act(async () => {
      editor.removeAttribute('aria-disabled');
    });
    const expectedFocus = interaction === 'none' ? editor : interaction === 'focusin' ? minimize : dialog;
    expect(expectedFocus).toHaveFocus();
    expect(api.requests).toHaveLength(reads);
  },
);

it('does not intercept Escape on the report while the retained window is minimized', async () => {
  mount();
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
});

it('keeps one in-flight POST alive while minimized, publishes its reply and never resends on reopen', async () => {
  const api = chatApi();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let signal: AbortSignal | null | undefined;
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/chat')) {
      signal = init?.signal;
      await gate;
    }

    return api.fetcher(input, init);
  });
  mount(fetcher);
  const input = await open();
  fireEvent.change(input, { target: { value: 'Что проверить?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  await screen.findByText('ИИ готовит ответ');
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  expect(signal?.aborted).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  expect(screen.getByText('ИИ готовит ответ')).toBeVisible();
  expect(screen.getByRole('article', { name: 'Текущий вопрос' })).toHaveTextContent('Что проверить?');
  expect(input).toHaveValue('');
  expect(input).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  await act(async () => release());
  await open();
  expect(await screen.findByText(/исходную находку/)).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Текущий вопрос' })).toBeNull();
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
});

it('dismisses on source navigation without stealing report focus', async () => {
  const target = document.createElement('button');
  target.textContent = 'Раздел отчёта';
  document.body.append(target);
  const navigate = vi.fn(() => {
    target.focus();

    return true;
  });
  try {
    mount(undefined, navigate);
    await open();
    fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: 'Что проверить?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    fireEvent.click(await citationLink());
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(target).toHaveFocus());
  } finally {
    target.remove();
  }
});

it('keeps the window open when source navigation is refused', async () => {
  const navigate = vi.fn(() => false);
  mount(undefined, navigate);
  await open();
  fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: 'Что проверить?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  fireEvent.click(await citationLink());
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
});

it('enforces the panel UTF-8 limit on controlled drafts and sends Markdown unchanged only on explicit submit', async () => {
  const { api } = mount();
  const input = (await open()) as HTMLTextAreaElement;
  const boundary = 'я '.repeat(682) + 'я';
  fireEvent.change(input, { target: { value: boundary } });
  expect(input).toHaveAttribute('aria-invalid', 'false');
  expect(document.getElementById('scan-chat-input-count')).toBeNull();
  const overLimit = 'я '.repeat(683);
  fireEvent.change(input, { target: { value: overLimit } });
  expect(input).toHaveValue(overLimit);
  expect(screen.queryByText(/В вопросе:/)).toBeNull();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
  const markdown = '**Проверить** образ\n\n- Пересобрать\n\n```text\nпример\n```';
  fireEvent.change(input, { target: { value: markdown } });
  expect(input).toHaveAttribute('aria-invalid', 'false');
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  await screen.findByText(/исходную находку/);
  const posts = api.requests.filter((request) => request.init.method === 'POST');
  expect(posts).toHaveLength(1);
  expect(JSON.parse(String(posts[0].init.body)).question).toBe(markdown);
});

it('a new parent scope key resets the window and discards the old mounted draft', async () => {
  const { view, client, transport } = mount();
  const oldInput = await open();
  fireEvent.change(oldInput, { target: { value: 'Старый черновик' } });
  view.rerender(<ScanChatWidget key="new-scope" status={status} client={client} transport={transport} />);
  expect(oldInput).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(await open()).toHaveValue('');
});

// Explicit Tiptap OverrideEscape stand-in: native target handling queues a blur,
// and the callback keeps the same retained DOM node. No real frames or sleeps.
function deferredEditorBlur(input: HTMLElement, stopPropagation = false) {
  const frames: FrameRequestCallback[] = [];
  const schedule = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback);

    return frames.length;
  });
  const overrideEscape = vi.fn((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) {
      return;
    }

    window.requestAnimationFrame(() => {
      input.blur();
      window.getSelection()?.removeAllRanges();
    });
    event.preventDefault();

    if (stopPropagation) {
      event.stopPropagation();
    }
  });
  input.addEventListener('keydown', overrideEscape);

  return {
    schedule,
    overrideEscape,
    flush: () =>
      act(() => {
        for (const frame of frames.splice(0)) {
          frame(0);
        }
      }),
  };
}

async function editorEscape(input: HTMLElement, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...options });
  await act(async () => {
    input.dispatchEvent(event);
  });

  return event;
}

it('the deferred-blur stand-in really blurs the same refocused node when no widget owns Escape', async () => {
  const input = document.createElement('textarea');
  document.body.append(input);
  try {
    input.focus();
    const engine = deferredEditorBlur(input);
    await editorEscape(input);
    expect(engine.overrideEscape).toHaveBeenCalledTimes(1);
    expect(engine.schedule).toHaveBeenCalledTimes(1);
    input.blur();
    input.focus();
    expect(input).toHaveFocus();
    engine.flush();
    expect(document.body).toHaveFocus();
  } finally {
    input.remove();
  }
});

it.each([false, true])(
  'owns bare editor Escape before deferred blur can schedule, even if the engine stops propagation=%s',
  async (stopPropagation) => {
    const { api } = mount();
    const input = await open();
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: '**Retained** immediate-reopen draft' } });
    const reads = api.requests.length;
    const engine = deferredEditorBlur(input, stopPropagation);
    for (let cycle = 0; cycle < 15; cycle++) {
      const event = await editorEscape(input);
      expect(event.defaultPrevented).toBe(true);
      const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
      expect(launcher).toHaveFocus();
      expect(input).not.toBeVisible();
      // Commit reopening immediately, before flushing any of the engine's queued frames.
      fireEvent.click(launcher);
      expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toBe(input);
      expect(input).toHaveFocus();
      engine.flush();
      expect(input).toHaveFocus();
      expect(input).toHaveValue('**Retained** immediate-reopen draft');
    }
    expect(engine.overrideEscape).not.toHaveBeenCalled();
    expect(engine.schedule).not.toHaveBeenCalled();
    expect(api.requests).toHaveLength(reads);
    expect(api.requests.every((request) => request.init.method === 'GET')).toBe(true);
  },
);

it('does not claim already-prevented editor Escape or override the earlier event owner', async () => {
  mount();
  const input = await open();
  await waitFor(() => expect(input).toHaveFocus());
  const engine = deferredEditorBlur(input);
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  event.preventDefault();
  await act(async () => {
    input.dispatchEvent(event);
  });
  expect(engine.overrideEscape).toHaveBeenCalledTimes(1);
  expect(engine.schedule).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
  expect(input).toHaveFocus();
});

it('leaves composing Escape to the editor without closing the window or swallowing the event', async () => {
  mount();
  const input = await open();
  await waitFor(() => expect(input).toHaveFocus());
  const engine = deferredEditorBlur(input);
  const event = await editorEscape(input, { isComposing: true });
  expect(engine.overrideEscape).toHaveBeenCalledTimes(1);
  expect(engine.schedule).not.toHaveBeenCalled();
  expect(event.defaultPrevented).toBe(false);
  expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
  expect(input).toHaveFocus();
});

it('leaves Escape to the IME when the browser reports key code 229 without isComposing', async () => {
  mount();
  const input = await open();
  await waitFor(() => expect(input).toHaveFocus());
  const targetHandler = vi.fn();
  input.addEventListener('keydown', targetHandler);
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  Object.defineProperty(event, 'keyCode', { value: 229 });
  await act(async () => {
    input.dispatchEvent(event);
  });
  expect(targetHandler).toHaveBeenCalledOnce();
  expect(event.defaultPrevented).toBe(false);
  expect(input).toHaveFocus();
});

it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const)(
  'does not turn modified %s+Escape into widget dismissal',
  async (modifier) => {
    mount();
    const input = await open();
    await waitFor(() => expect(input).toHaveFocus());
    const targetHandler = vi.fn();
    input.addEventListener('keydown', targetHandler);
    const event = await editorEscape(input, { [modifier]: true });
    expect(targetHandler).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
    expect(input).toHaveFocus();
  },
);

it.each([
  { location: 'inline suggestion', className: 'bn-suggestion-menu', role: 'listbox', portal: false },
  { location: 'inline formatting', className: 'bn-formatting-toolbar', role: 'menu', portal: false },
  { location: 'controlled portal listbox', className: '', role: 'listbox', portal: true },
  { location: 'controlled portal menu', className: '', role: 'menu', portal: true },
])(
  'retains $location ownership even if its target handler removes the menu before bubbling',
  async ({ className, role, portal }) => {
    mount();
    const input = await open();
    await waitFor(() => expect(input).toHaveFocus());
    const widget = screen.getByRole('dialog', { name: 'Ассистент отчёта' });
    const menu = document.createElement('div');
    menu.id = 'synthetic-editor-menu';
    menu.className = className;
    menu.setAttribute('role', role);
    (portal ? document.body : widget).append(menu);

    if (portal) {
      input.setAttribute('aria-controls', menu.id);
    }

    const dismissMenu = vi.fn(() => {
      menu.remove();
      input.removeAttribute('aria-controls');
    });
    input.addEventListener('keydown', dismissMenu);
    try {
      const event = await editorEscape(input);
      expect(dismissMenu).toHaveBeenCalledTimes(1);
      // Intentionally not prevented/stopped by this adapter: capture must remember ownership.
      expect(event.defaultPrevented).toBe(false);
      expect(widget).toBeVisible();
      expect(input).toHaveFocus();
    } finally {
      menu.remove();
    }
  },
);

it.each(['hidden', 'aria-hidden', 'display-none', 'visibility-hidden'])(
  'ignores a %s menu when claiming bare editor Escape',
  async (visibility) => {
    mount();
    const input = await open();
    await waitFor(() => expect(input).toHaveFocus());
    const menu = document.createElement('div');
    menu.className = 'bn-suggestion-menu';

    if (visibility === 'hidden') {
      menu.hidden = true;
    }

    if (visibility === 'aria-hidden') {
      menu.setAttribute('aria-hidden', 'true');
    }

    if (visibility === 'display-none') {
      menu.style.display = 'none';
    }

    if (visibility === 'visibility-hidden') {
      menu.style.visibility = 'hidden';
    }

    screen.getByRole('dialog', { name: 'Ассистент отчёта' }).append(menu);
    const engine = deferredEditorBlur(input);
    await editorEscape(input);
    expect(engine.overrideEscape).not.toHaveBeenCalled();
    expect(engine.schedule).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Открыть чат по отчёту' })).toHaveFocus();
  },
);

it('does not claim Escape while focus belongs to the report outside the retained widget', async () => {
  mount();
  const input = await open();
  const report = document.createElement('button');
  document.body.append(report);
  try {
    report.focus();
    const event = await editorEscape(report);
    expect(event.defaultPrevented).toBe(false);
    const staleTargetEvent = await editorEscape(input);
    expect(staleTargetEvent.defaultPrevented).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
    expect(report).toHaveFocus();
  } finally {
    report.remove();
  }
});

it('leaves Alt+F10 and toolbar-owned Escape-to-text with the composer instead of closing the widget', async () => {
  const { api } = mount();
  const input = await open();
  await waitFor(() => expect(input).toHaveFocus());
  fireEvent.change(input, { target: { value: 'Keep formatting draft' } });
  const reads = api.requests.length;
  const tool = document.createElement('button');
  tool.type = 'button';
  tool.textContent = 'Synthetic composer tool';
  input.parentElement!.append(tool);
  const enterToolbar = vi.fn((event: KeyboardEvent) => {
    if (event.key === 'F10' && event.altKey) {
      event.preventDefault();
      tool.focus();
    }
  });
  const returnToText = vi.fn((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      input.focus();
    }
  });
  input.addEventListener('keydown', enterToolbar);
  tool.addEventListener('keydown', returnToText);
  fireEvent.keyDown(input, { key: 'F10', altKey: true });
  expect(enterToolbar).toHaveBeenCalledTimes(1);
  expect(tool).toHaveFocus();
  await editorEscape(tool);
  expect(returnToText).toHaveBeenCalledTimes(1);
  expect(input).toHaveFocus();
  expect(input).toHaveValue('Keep formatting draft');
  expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
  expect(api.requests).toHaveLength(reads);
});

it('leaves Escape in the actual info-dialog portal to its owner, retaining the widget and draft', async () => {
  const { api } = mount();
  const input = await open();
  fireEvent.change(input, { target: { value: 'Retained across info dialog' } });
  const reads = api.requests.length;
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Данные и использование' });
  await user.click(trigger);
  const info = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(info).toBeVisible();
  await user.keyboard('{Escape}');
  expect(info).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
  expect(input).toHaveValue('Retained across info dialog');
  expect(api.requests).toHaveLength(reads);
});
