import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render as renderUi, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { ChatConsentPanel } from '@/features/auth/ui/ChatConsentPanel/ChatConsentPanel';
import { saveChatConsent } from '@/shared/api/auth/chatConsent';
import { transitionScanSession } from '@/shared/api/auth/scanSession';

const client = new QueryClient();
const endpoint = '/api/v1/auth/chat-consent';
const consentAnchor = '/account#account-chat-consent';
const owner = 'consent-owner';
const version = 'a'.repeat(64);
const revision = 'b'.repeat(32);
const nextRevision = 'c'.repeat(32);
const consent = (policyVersion: string | null, currentRevision: string | null) =>
  Response.json({ subject: owner, policyVersion, revision: currentRevision });
const revokeButton = () => screen.getByRole('button', { name: 'Отозвать согласие на ИИ-чат' });
const checkButton = () => screen.getByRole('button', { name: 'Проверить согласие' });
const panelHeading = () => screen.getByRole('heading', { name: 'Согласие на ИИ-чат' });

function render(ui: ReactElement, path = '/account') {
  return renderUi(ui, {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>,
  });
}

function watchAnchorFocus() {
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  const scroll = vi.fn();
  const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  onTestFinished(() => {
    focus.mockRestore();

    if (originalScroll) {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });

  return { focus, scroll };
}

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((complete) => {
    resolve = complete;
  });

  return { promise, resolve };
}

beforeEach(() => transitionScanSession(owner, client, true));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  transitionScanSession(null, client, true);
  localStorage.clear();
});

it.each([
  { state: 'saved', reply: () => consent(version, revision), message: 'Согласие сохранено' },
  { state: 'not saved', reply: () => consent(null, null), message: 'Согласие не сохранено' },
  {
    state: 'read error',
    reply: () => new Response(null, { status: 503 }),
    message: 'Не удалось проверить согласие',
  },
])('scrolls to and focuses a delayed $state consent anchor once', async ({ reply, message }) => {
  const read = deferredResponse();
  const fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(read.promise);
  vi.stubGlobal('fetch', fetcher);
  const { focus, scroll } = watchAnchorFocus();
  render(
    <div id="site-content" tabIndex={-1}>
      <ChatConsentPanel subject={owner} />
    </div>,
    consentAnchor,
  );
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(focus).not.toHaveBeenCalled();
  expect(scroll).not.toHaveBeenCalled();
  // The layout may put focus on its route container while the consent section is still absent.
  document.getElementById('site-content')?.focus();
  focus.mockClear();

  await act(async () => read.resolve(reply()));

  expect(screen.getByRole('status')).toHaveTextContent(message);
  expect(panelHeading()).toHaveFocus();
  expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'instant' });
  expect(fetcher.mock.calls.map(([path, init]) => [path, init?.method])).toEqual([[endpoint, 'GET']]);
});

it('shows only the revoke action for a verified consent', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        subject: owner,
        policyVersion: version,
        revision,
        source: 'github',
        acceptedAt: '2026-10-25T10:00:00Z',
      }),
    ),
  );
  render(<ChatConsentPanel subject={owner} />);
  expect(await screen.findByRole('button', { name: 'Отозвать согласие на ИИ-чат' })).toBeVisible();
  expect(screen.queryByText(/Отчёты GitHub/)).toBeNull();
  expect(screen.queryByText(version)).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByRole('status')).toHaveClass('sr-only');
});

it.each([false, true])(
  'does not reclaim a pending anchor after focus moves elsewhere (blur: %s)',
  async (blur) => {
    const read = deferredResponse();
    const fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(read.promise);
    vi.stubGlobal('fetch', fetcher);
    const { focus, scroll } = watchAnchorFocus();
    const user = userEvent.setup();
    render(
      <>
        <ChatConsentPanel subject={owner} />
        <button type="button">Следующий раздел</button>
      </>,
      consentAnchor,
    );
    const other = screen.getByRole('button', { name: 'Следующий раздел' });

    if (blur) {
      other.focus();
    } else {
      await user.tab();
    }

    expect(other).toHaveFocus();

    if (blur) {
      other.blur();
    }

    focus.mockClear();

    await act(async () => read.resolve(consent(version, revision)));

    expect(panelHeading()).toBeVisible();
    expect(blur ? document.body : other).toHaveFocus();
    expect(focus).not.toHaveBeenCalled();
    expect(scroll).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

it('does not refocus on a same-entry remount but handles returning to that history entry', async () => {
  function Account({ showPanel = true }) {
    const navigate = useNavigate();

    return (
      <>
        {showPanel ? <ChatConsentPanel subject={owner} /> : null}
        <button type="button" onClick={() => void navigate('/account')}>
          Аккаунт без якоря
        </button>
        <button type="button" onClick={() => void navigate(-1)}>
          Назад
        </button>
      </>
    );
  }

  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => consent(version, revision));
  vi.stubGlobal('fetch', fetcher);
  const { focus, scroll } = watchAnchorFocus();
  const page = render(<Account />, consentAnchor);
  const heading = await screen.findByRole('heading', { name: 'Согласие на ИИ-чат' });
  expect(heading).toHaveFocus();
  expect(focus).toHaveBeenCalledTimes(1);
  heading.blur();

  page.rerender(<Account showPanel={false} />);
  page.rerender(<Account />);
  expect(await screen.findByRole('heading', { name: 'Согласие на ИИ-чат' })).not.toHaveFocus();
  expect(focus).toHaveBeenCalledTimes(1);
  expect(scroll).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Аккаунт без якоря' }));
  expect(focus).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
  expect(panelHeading()).toHaveFocus();
  expect(focus).toHaveBeenCalledTimes(2);
  expect(scroll).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'GET']);
});

it('does not repeat the anchor jump when revoke hands focus back to the heading', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(consent(version, revision))
    .mockResolvedValueOnce(consent(null, nextRevision))
    .mockResolvedValueOnce(consent(null, nextRevision));
  vi.stubGlobal('fetch', fetcher);
  const { focus, scroll } = watchAnchorFocus();
  render(<ChatConsentPanel subject={owner} />, consentAnchor);
  const status = await screen.findByRole('status');
  expect(panelHeading()).toHaveFocus();

  const button = revokeButton();
  button.focus();
  focus.mockClear();
  fireEvent.click(button);

  expect(await screen.findByText(/Согласие не сохранено/)).toBe(status);
  expect(panelHeading()).toHaveFocus();
  expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'PUT', 'GET']);
});

it('keeps keyboard focus during revoke and confirmation, then hands it off when the action disappears', async () => {
  const write = deferredResponse();
  const confirmation = deferredResponse();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(consent(version, revision))
    .mockReturnValueOnce(write.promise)
    .mockReturnValueOnce(confirmation.promise)
    .mockResolvedValueOnce(consent(null, nextRevision));
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  const page = render(
    <>
      <ChatConsentPanel subject={owner} />
      <button type="button">Следующий раздел</button>
    </>,
  );
  const status = await screen.findByRole('status');
  expect(status).toHaveTextContent('Согласие сохранено');
  const button = revokeButton();
  await user.tab();
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(status).toHaveTextContent('Отзываем согласие');
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute('aria-disabled', 'true');
  await user.keyboard(' ');
  fireEvent.click(button);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1][1]).toMatchObject({
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
  });
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
    subject: owner,
    policyVersion: null,
    revision,
  });

  await act(async () => write.resolve(consent(null, nextRevision)));
  expect(status).toHaveTextContent('Проверяем согласие');
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(button);
  expect(fetcher).toHaveBeenCalledTimes(3);

  await act(async () => confirmation.resolve(consent(null, nextRevision)));
  expect(status).toHaveTextContent('Согласие не сохранено');
  expect(status).not.toHaveTextContent('Откройте чат нужного отчёта');
  expect(button).not.toBeInTheDocument();
  expect(panelHeading()).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('link', { name: 'Мои проверки' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('link', { name: 'Условия чата' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Следующий раздел' })).toHaveFocus();

  page.unmount();
  expect(localStorage.length).toBe(0);
  render(<ChatConsentPanel subject={owner} />);
  expect(await screen.findByRole('status')).toHaveTextContent('Согласие не сохранено');
  expect(fetcher.mock.calls.map(([path, init]) => [path, init?.method])).toEqual([
    [endpoint, 'GET'],
    [endpoint, 'PUT'],
    [endpoint, 'GET'],
    [endpoint, 'GET'],
  ]);
});

it('stays absent on an old server without a local grant or missing-consent message', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('Not found', { status: 404 }));
  vi.stubGlobal('fetch', fetcher);
  await act(async () => {
    render(<ChatConsentPanel subject={owner} />);
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  expect(screen.queryByText(/согласие/i)).not.toBeInTheDocument();
});

it('shows an unknown state on read and revoke errors; retry only reads, never repeats the PUT', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('private server data', { status: 503 }))
    .mockResolvedValueOnce(consent(version, revision))
    .mockRejectedValueOnce(new Error('private transport detail'))
    .mockResolvedValueOnce(consent(null, nextRevision));
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  render(
    <div className="demo-auth">
      <style>{readFileSync('src/pages/auth/demo-auth.css', 'utf8')}</style>
      <div className="demo-auth__panel">
        <ChatConsentPanel subject={owner} />
      </div>
    </div>,
  );
  const status = await screen.findByRole('status');
  expect(status).toHaveTextContent('Не удалось проверить согласие.');
  expect(getComputedStyle(status).fontSize).toBe('14px');
  expect(screen.queryByRole('button', { name: 'Отозвать согласие на ИИ-чат' })).not.toBeInTheDocument();
  await user.tab();
  expect(checkButton()).toHaveFocus();
  await user.keyboard('{Enter}');
  const button = await screen.findByRole('button', { name: 'Отозвать согласие на ИИ-чат' });
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await screen.findByText(/Не удалось подтвердить отзыв/)).toBe(status);
  expect(status).toBeVisible();
  expect(status).toHaveClass('demo-auth__error');
  expect(getComputedStyle(status).fontSize).toBe('14px');
  expect(checkButton()).toHaveFocus();
  expect(document.body).not.toHaveTextContent(/private|Согласие (не )?сохранено/);
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'GET', 'PUT']);
  await user.keyboard('{Enter}');
  expect(await screen.findByText(/Согласие не сохранено/)).toBe(status);
  expect(panelHeading()).toHaveFocus();
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'GET', 'PUT', 'GET']);
});

it('refreshes on a revision conflict and requires another activation to revoke the newer grant', async () => {
  const refreshed = deferredResponse();
  const revokedRevision = 'd'.repeat(32);
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(consent(version, revision))
    .mockResolvedValueOnce(Response.json({ errorCode: 'CHAT_CONSENT_CHANGED' }, { status: 409 }))
    .mockReturnValueOnce(refreshed.promise)
    .mockResolvedValueOnce(consent(null, revokedRevision))
    .mockResolvedValueOnce(consent(null, revokedRevision));
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  render(<ChatConsentPanel subject={owner} />);
  const button = await screen.findByRole('button', { name: 'Отозвать согласие на ИИ-чат' });
  await user.tab();
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await screen.findByText(/Согласие изменилось/)).toBeVisible();
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute('aria-disabled', 'true');
  await user.keyboard('{Enter}');
  await act(async () => refreshed.resolve(consent(version, nextRevision)));
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'PUT', 'GET']);
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
    subject: owner,
    policyVersion: null,
    revision,
  });

  expect(button).toHaveFocus();
  expect(button).not.toHaveAttribute('aria-disabled');
  expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
  await user.keyboard('{Enter}');
  expect(await screen.findByText(/Согласие не сохранено/)).toBeVisible();
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'PUT', 'GET', 'PUT', 'GET']);
  expect(JSON.parse(String(fetcher.mock.calls[3][1]?.body))).toEqual({
    subject: owner,
    policyVersion: null,
    revision: nextRevision,
  });
});

it.each([
  {
    outcome: 'successful',
    reply: () => consent(null, nextRevision),
    message: 'Согласие не сохранено',
    methods: ['GET', 'PUT', 'GET'],
  },
  {
    outcome: 'failed',
    reply: () => new Response(null, { status: 503 }),
    message: 'Не удалось подтвердить отзыв',
    methods: ['GET', 'PUT'],
  },
])('leaves focus elsewhere when a $outcome revoke settles after Tab', async ({ reply, message, methods }) => {
  const write = deferredResponse();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(consent(version, revision))
    .mockReturnValueOnce(write.promise)
    .mockResolvedValueOnce(consent(null, nextRevision));
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  render(
    <>
      <ChatConsentPanel subject={owner} />
      <button type="button">Следующий раздел</button>
    </>,
  );
  const button = await screen.findByRole('button', { name: 'Отозвать согласие на ИИ-чат' });
  const other = screen.getByRole('button', { name: 'Следующий раздел' });
  await user.tab();
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.tab();
  expect(other).toHaveFocus();
  await act(async () => write.resolve(reply()));
  expect(screen.getByRole('status')).toHaveTextContent(message);
  expect(other).toHaveFocus();
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(methods);
});

it('ignores a pending revoke response after the session changes', async () => {
  const write = deferredResponse();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(consent(version, revision))
    .mockReturnValueOnce(write.promise);
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  render(
    <>
      <ChatConsentPanel subject={owner} />
      <button type="button">Следующий раздел</button>
    </>,
  );
  await screen.findByRole('button', { name: 'Отозвать согласие на ИИ-чат' });
  await user.tab();
  await user.keyboard('{Enter}');
  const signal = fetcher.mock.calls[1][1]?.signal;
  expect(signal?.aborted).toBe(false);
  act(() => transitionScanSession('different-owner', client));
  expect(signal?.aborted).toBe(true);
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  const other = screen.getByRole('button', { name: 'Следующий раздел' });
  other.focus();
  await act(async () => write.resolve(consent(null, nextRevision)));
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  expect(other).toHaveFocus();
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'PUT']);
});

it('aligns the dark consent button with the full width save button', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => consent(version, revision)),
  );
  render(
    <div className="demo-auth">
      <style>{readFileSync('src/pages/auth/demo-auth.css', 'utf8')}</style>
      <div className="demo-auth__panel demo-auth__settings">
        <ChatConsentPanel subject={owner} />
      </div>
    </div>,
  );
  const button = await screen.findByRole('button', { name: 'Отозвать согласие на ИИ-чат' });
  const style = getComputedStyle(button);
  expect(style.width).toBe('100%');
  expect(style.backgroundColor).toBe('rgb(16, 17, 22)');
});

it('re-reads on another same-tab writer and hides private state as soon as the session changes', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(consent(null, null))
    .mockResolvedValueOnce(consent(version, revision))
    .mockResolvedValueOnce(consent(version, revision));
  vi.stubGlobal('fetch', fetcher);
  render(<ChatConsentPanel subject={owner} />);
  expect(await screen.findByRole('status')).toHaveTextContent('Согласие не сохранено');
  await act(async () => {
    await saveChatConsent(owner, version, null, new AbortController().signal);
  });
  expect(revokeButton()).toBeVisible();
  act(() => transitionScanSession('different-owner', client));
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'PUT', 'GET']);
});
