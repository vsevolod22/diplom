import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { saveImageCommand } from '@/features/archive-upload/model/archiveInput';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { BROWSER_SESSION_QUERY_KEY } from '@/shared/api/auth/readBrowserSession';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const owner = 'archive-owner';
const scanId = 'c0871baa-6099-446a-8311-f37ced8c538a';
const image = 'registry.example.org:5000/my-team/api:v1.2-RC';
const requests: UploadRequest[] = [];

class UploadRequest {
  open = vi.fn();
  setRequestHeader = vi.fn();
  send = vi.fn<(body: FormData) => void>();
  abort = vi.fn(() => this.onabort?.());
  upload: {
    onprogress?: (event: ProgressEvent) => void;
    onload?: () => void;
  } = {};
  onload?: () => void;
  onabort?: () => void;
  onerror?: () => void;
  status = 0;
  response: unknown;
  withCredentials = false;

  constructor() {
    requests.push(this);
  }

  async respond(status: number, response: unknown) {
    this.status = status;
    this.response = response;
    await act(async () => this.onload?.());
  }
}

beforeEach(() => {
  vi.stubGlobal('XMLHttpRequest', UploadRequest);
  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
  transitionScanSession(owner, client, true);
});

afterEach(() => {
  cleanup();
  requests.length = 0;
  transitionScanSession(null, client, true);
  client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function Destination() {
  return <p>{useLocation().pathname}</p>;
}

function renderPage(demo = false) {
  const { generation } = scanSession();
  const live: LiveContext = {
    scope: ['live-scans', generation, owner],
    transport: createAuthorizedScanTransport({ subject: owner, currentSubject: () => scanSession().subject }),
  };

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/scans/new']}>
        <LiveScanContext.Provider value={live}>
          <Routes>
            <Route path="/scans/new" element={<ScanCreatePage demo={demo} />} />
            <Route path="*" element={<Destination />} />
          </Routes>
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function open() {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить образ' }));

  return within(screen.getByRole('dialog', { name: 'Загрузить образ' }));
}

function file(name: string, size = 1024) {
  // Avoid allocating a 256 MiB buffer just to exercise the size boundary.
  return Object.defineProperty(new File(['test'], name), 'size', { value: size });
}

function fill() {
  const dialog = open();
  fireEvent.change(dialog.getByLabelText('Имя образа'), { target: { value: image } });
  fireEvent.drop(dialog.getByRole('button', { name: 'Выбрать: Архив образа' }), {
    dataTransfer: { files: [file('image.tar', 256 * 1024 * 1024)] },
  });

  return { dialog, launch: dialog.getByRole('button', { name: 'Запустить проверку' }) };
}

it('keeps archive upload out of demo even with a live session', () => {
  renderPage(true);
  expect(screen.queryByRole('button', { name: 'Загрузить образ' })).toBeNull();
});

it('opens by keyboard without GitHub, copies the exact command and restores focus on Escape', async () => {
  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'false');
  const user = userEvent.setup();
  renderPage();
  const trigger = screen.getByRole('button', { name: 'Загрузить образ' });
  trigger.focus();
  await user.keyboard('{Enter}');
  const dialog = screen.getByRole('dialog', { name: 'Загрузить образ' });
  expect(dialog).toHaveAccessibleDescription(/на сервер и будут удалены после анализа/);
  expect(within(dialog).getByLabelText('Имя образа')).toHaveFocus();
  await user.keyboard('my-app:latest');
  await user.tab();
  expect(within(dialog).getByRole('button', { name: 'Скопировать команду' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await navigator.clipboard.readText()).toBe('docker image save -o image.tar my-app:latest');
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(requests).toHaveLength(0);
});

it('does not interpolate shell syntax or options into the command or send an invalid name', () => {
  const { dialog, launch } = fill();
  const input = dialog.getByLabelText('Имя образа');

  for (const name of [
    '--help',
    '-o:123/app',
    'app;id',
    'app && echo x',
    'app:$(id)',
    'app`id`',
    'app\nid',
    'app|cat',
    'app>file',
    'app -o other',
    'app\\',
    'a'.repeat(513),
  ]) {
    expect(saveImageCommand(name)).toBeNull();
  }

  fireEvent.change(input, { target: { value: 'app;id' } });
  fireEvent.click(launch);
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(dialog.queryByText(/docker image save/)).toBeNull();
  expect(dialog.queryByText('Скопировать команду')).toBeNull();
  expect(requests).toHaveLength(0);
});

it('validates a single archive, the optional file limits and a closed invalid disclosure', () => {
  const dialog = open();
  const launch = dialog.getByRole('button', { name: 'Запустить проверку' });
  fireEvent.change(dialog.getByLabelText('Имя образа'), { target: { value: 'api' } });
  fireEvent.click(launch);
  const drop = dialog.getByRole('button', { name: 'Выбрать: Архив образа' });
  expect(drop).toHaveFocus();

  for (const files of [
    [file('a.tar'), file('b.tar')],
    [file('a.tar.gz')],
    [file('empty.tar', 0)],
    [file('a.tar', 256 * 1024 * 1024 + 1)],
  ]) {
    fireEvent.drop(drop, { dataTransfer: { files } });
    expect(drop).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(launch);
  }

  fireEvent.change(dialog.getByLabelText('Архив образа'), { target: { files: [file('app.tar')] } });
  expect(drop).toHaveAttribute('aria-invalid', 'false');
  const summary = dialog.getByText('Дополнительные файлы');
  expect(summary.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(summary);
  fireEvent.change(dialog.getByLabelText('Dockerfile'), {
    target: { files: [file('Dockerfile', 128 * 1024 + 1)] },
  });
  expect(dialog.getByRole('alert')).toHaveTextContent('128 КиБ');
  fireEvent.click(summary);
  fireEvent.click(launch);
  expect(summary.closest('details')).toHaveAttribute('open');
  expect(dialog.getByRole('button', { name: 'Выбрать: Dockerfile' })).toHaveFocus();
  fireEvent.click(dialog.getByRole('button', { name: 'Убрать: Dockerfile' }));
  const signature = dialog.getByLabelText('Подпись');
  fireEvent.change(signature, { target: { files: [file('wrong.txt')] } });
  expect(dialog.getByRole('alert')).toHaveTextContent('.sig');
  fireEvent.change(signature, { target: { files: [file('app.sig', 16 * 1024 + 1)] } });
  expect(dialog.getByRole('alert')).toHaveTextContent('16 КиБ');
  fireEvent.click(launch);
  expect(requests).toHaveLength(0);
});

it('sends one same-origin multipart request bound to the owner, shows progress and opens the receipt', async () => {
  const { dialog, launch } = fill();
  fireEvent.click(dialog.getByText('Дополнительные файлы'));
  const dockerfile = file('Dockerfile', 128 * 1024);
  const signature = file('image.sig', 16 * 1024);
  fireEvent.change(dialog.getByLabelText('Dockerfile'), { target: { files: [dockerfile] } });
  fireEvent.change(dialog.getByLabelText('Подпись'), { target: { files: [signature] } });
  launch.focus();
  fireEvent.click(launch);
  fireEvent.click(launch);
  expect(launch).toHaveFocus();
  expect(launch).toHaveAttribute('aria-disabled', 'true');
  expect(requests).toHaveLength(1);
  const [request] = requests;
  expect(request.open).toHaveBeenCalledWith('POST', '/api/v1/browser/archive-scans');
  expect(request.withCredentials).toBe(false);
  expect(request.setRequestHeader.mock.calls).toEqual([['X-Archive-Subject', owner]]);
  expect(request.send).toHaveBeenCalledTimes(1);
  const [[body]] = request.send.mock.calls;
  expect(body).toBeInstanceOf(FormData);
  expect([...body.keys()]).toEqual(['imageReference', 'archive', 'dockerfile', 'signature']);
  expect(body.get('imageReference')).toBe(image);
  expect(body.get('archive')).toMatchObject({ name: 'image.tar' });
  expect(body.get('dockerfile')).toBe(dockerfile);
  expect(body.get('signature')).toBe(signature);
  act(() => {
    request.upload.onprogress?.(
      new ProgressEvent('progress', { lengthComputable: true, loaded: 2, total: 5 }),
    );
  });
  expect(dialog.getByRole('progressbar')).toHaveAttribute('value', '40');
  act(() => request.upload.onload?.());
  expect(dialog.getByText('Ожидаем подтверждения…')).toBeVisible();
  await request.respond(202, { scanId });
  expect(screen.getByText(`/scans/archive/${scanId}`)).toBeVisible();
});

it('cancels the upload, supports an explicit retry and aborts again on Escape', async () => {
  const notify = vi.spyOn(toast, 'info');
  const user = userEvent.setup();
  const { dialog, launch } = fill();
  await user.click(launch);
  const [first] = requests;
  expect([...first.send.mock.calls[0][0].keys()]).toEqual(['imageReference', 'archive']);
  await user.click(dialog.getByRole('button', { name: 'Отменить загрузку' }));
  expect(first.abort).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenCalledWith('Загрузка отменена.');
  expect(dialog.queryByText('Загрузка отменена.')).toBeNull();
  notify.mockRestore();
  expect(launch).toHaveFocus();
  expect(dialog.queryByRole('progressbar')).toBeNull();
  await user.keyboard('{Enter}');
  expect(requests).toHaveLength(2);
  await first.respond(202, { scanId });
  expect(dialog.getByRole('progressbar')).toBeVisible();
  await user.keyboard('{Escape}');
  expect(requests[1].abort).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('does not claim to cancel a scan after the last byte has been sent', async () => {
  const { dialog, launch } = fill();
  fireEvent.click(launch);
  const [request] = requests;
  act(() => request.upload.onload?.());
  fireEvent.click(dialog.getByRole('button', { name: 'Прекратить ожидание' }));
  expect(dialog.getByText(/Файлы уже отправлены/)).toBeVisible();
  await request.respond(202, { scanId });
  expect(dialog.getByLabelText('Имя образа')).toHaveValue(image);
  expect(requests).toHaveLength(1);
});

it('keeps the selection on a network failure and never retries automatically', async () => {
  const { dialog, launch } = fill();
  fireEvent.click(launch);
  await act(async () => requests[0].onerror?.());
  expect(dialog.getByRole('alert')).toHaveTextContent('Проверьте историю');
  expect(dialog.getByText('image.tar')).toBeVisible();
  expect(requests).toHaveLength(1);
  fireEvent.click(launch);
  expect(requests).toHaveLength(2);
  expect(dialog.queryByRole('alert')).toBeNull();
});

it.each([owner, 'different-owner', null])(
  'retires the upload after a session transition to %s',
  async (next) => {
    const { launch } = fill();
    fireEvent.click(launch);
    const [request] = requests;
    act(() => transitionScanSession(next, client, true));
    expect(request.abort).toHaveBeenCalledOnce();
    await request.respond(202, { scanId });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(`/scans/archive/${scanId}`)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Загрузить образ' })).toBeNull();
  },
);

it.each([
  [400, { errorCode: 'INVALID_ARCHIVE' }, 'прочитать архив'],
  [400, { errorCode: 'INVALID_IMAGE_REFERENCE' }, 'имя и тег'],
  [413, { errorCode: 'ARCHIVE_TOO_LARGE' }, 'слишком большой'],
  [429, { errorCode: 'ARCHIVE_BUSY' }, 'занят'],
  [503, { errorCode: 'ARCHIVE_UNAVAILABLE' }, 'временно недоступна'],
  [401, {}, 'Сессия истекла'],
  [403, {}, 'нет доступа'],
  [202, { scanId: '../private' }, 'подтвердить запуск'],
  [200, { scanId }, 'подтвердить запуск'],
] as const)('handles HTTP %i with %j without retrying', async (status, response, message) => {
  const { dialog, launch } = fill();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  fireEvent.click(launch);
  await requests[0].respond(status, response);
  expect(dialog.getByRole('alert')).toHaveTextContent(new RegExp(message, 'i'));
  expect(dialog.getByLabelText('Имя образа')).toHaveValue(image);
  expect(launch).not.toHaveAttribute('aria-disabled');
  expect(requests).toHaveLength(1);

  if (status === 401 || status === 403) {
    expect(invalidate).toHaveBeenCalledWith(
      { queryKey: BROWSER_SESSION_QUERY_KEY, exact: true },
      { cancelRefetch: false },
    );
  }
});
