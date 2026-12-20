import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { ScanListPage } from '@/pages/scans/ScanListPage';
import { MAX_RELEASE_INPUT_LENGTH } from '@/features/release-verification/images';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import {
  parseCurrentList,
  parseCurrentStatus,
  type ScanStatus,
  type ScanTransport,
} from '@/shared/api/scans/scanTransport';

const digest = `sha256:${'e'.repeat(64)}`;
const image = `registry-1.docker.io/test/worker@${digest}`;
const exactId = '00000000-0000-4000-8000-000000000001';
const amd64 = `${image} linux/amd64`;
const arm64 = `${image} linux/arm64`;
const listTrigger = 'Сверить образы релиза';
const resultList = 'Результаты сверки образов';

function mountList(
  listPage: NonNullable<ScanTransport['listPage']>,
  demo = false,
  get = vi.fn<ScanTransport['get']>(),
) {
  const create = vi.fn<ScanTransport['create']>();
  const list = vi.fn<ScanTransport['list']>();
  const transport: ScanTransport = {
    ...unavailableScanTransport,
    kind: 'live',
    capabilities: { ...unavailableScanTransport.capabilities, list: true },
    listPage,
    get,
    create,
    list,
  };
  const client = new QueryClient();
  function tree(owner: string) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[demo ? '/demo/scans' : '/scans']}>
          <LiveScanContext.Provider value={{ scope: ['live-scans', 1, owner], transport }}>
            <ScanListPage demo={demo} />
          </LiveScanContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }

  const view = render(tree('first-owner'));

  return { changeOwner: () => view.rerender(tree('second-owner')), get, create, list };
}

const savedPage = (nextCursor: string | null = null) =>
  parseCurrentList({
    scans: [{ scanId: exactId, state: 'failed', targetLabel: image, digest, platform: 'linux/amd64' }],
    nextCursor,
  });
const emptyPage = parseCurrentList({ scans: [], nextCursor: null });

const textarea = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Образы и платформы' });
const submit = () => screen.getByRole('button', { name: 'Сверить' });

async function openVerifier() {
  const trigger = await screen.findByText(listTrigger);
  fireEvent.click(trigger);

  return textarea();
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('uses only visible pages and updates all outcomes after explicit pagination, with keyboard access', async () => {
  const user = userEvent.setup();
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockResolvedValueOnce(savedPage('2:1'))
    .mockResolvedValueOnce(emptyPage);
  const calls = mountList(listPage);

  await user.click(await openVerifier());
  expect(textarea()).toHaveFocus();
  await user.paste(
    `${amd64}\n${arm64}\n${image.replace(digest, `sha256:${'f'.repeat(64)}`)} linux/amd64\nnot-pinned linux/amd64`,
  );
  await user.tab();
  expect(submit()).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(submit()).toHaveFocus();
  expect(textarea()).toHaveAttribute('aria-invalid', 'true');
  expect(textarea().nextElementSibling).toHaveTextContent(/Строка 4: .*SHA-256/);
  expect(textarea()).toHaveAccessibleDescription(/Строка 4: .*SHA-256/);

  const results = within(screen.getByRole('list', { name: resultList }));
  const [exact, other, missing, invalid] = results.getAllByRole('listitem').map((item) => within(item));
  const report = exact.getByRole('link', { name: 'Открыть отчёт — строка 1' });
  expect(report).toHaveAttribute('href', `/scans/${exactId}`);
  expect(exact.getByText('Статус проверки: Ошибка.')).toBeVisible();
  await user.tab();
  expect(report).toHaveFocus();
  expect(other.getByText('Отчёт для другой платформы:')).toBeVisible();
  expect(other.getByText('linux/amd64', { exact: true })).toBeVisible();
  expect(other.queryByText(/отчёта нет/)).not.toBeInTheDocument();
  expect(missing.getByText('На загруженных страницах отчёта нет.')).toBeVisible();
  expect(invalid.getByText(/Укажите каноническую ссылку Docker Hub/)).toBeVisible();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined]);
  expect(calls.get).not.toHaveBeenCalled();
  expect(calls.create).not.toHaveBeenCalled();
  expect(calls.list).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await missing.findByText('В полной истории отчёта нет.')).toBeVisible();
  expect(other.queryByText(/отчёта нет/)).not.toBeInTheDocument();
  expect(report).toBeVisible();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, '2:1']);
});

it('replaces an incomplete miss with an exact report if the user loads its page', async () => {
  const first = parseCurrentList({
    scans: [
      {
        scanId: '00000000-0000-4000-8000-000000000002',
        state: 'completed',
        targetLabel: 'registry-1.docker.io/test/worker:current',
        digest,
        platform: 'linux/amd64',
      },
    ],
    nextCursor: '2:1',
  });
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(savedPage());
  mountList(listPage);
  fireEvent.change(await openVerifier(), { target: { value: amd64 } });
  fireEvent.click(submit());
  expect(screen.getByText('На загруженных страницах отчёта нет.')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Открыть отчёт — строка 1' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await screen.findByRole('link', { name: 'Открыть отчёт — строка 1' })).toHaveAttribute(
    'href',
    `/scans/${exactId}`,
  );
});

it('does not call an unconfirmed history empty, even when the retained page has no cursor', async () => {
  const showError = vi.spyOn(toast, 'error');
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockRejectedValueOnce(new Error('Initial load failed'))
    .mockResolvedValueOnce(emptyPage)
    .mockRejectedValueOnce(new Error('Reload failed'));
  mountList(listPage);
  await waitFor(() => expect(showError.mock.lastCall?.[0]).toBe('Не удалось загрузить проверки'));
  expect(screen.queryByText(listTrigger)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  fireEvent.change(await openVerifier(), { target: { value: amd64 } });
  fireEvent.click(submit());
  expect(screen.getByText('В полной истории отчёта нет.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  await waitFor(() => expect(showError.mock.lastCall?.[0]).toBe('Не удалось обновить список'));
  expect(screen.getByText('На загруженных страницах отчёта нет.')).toBeVisible();
  expect(screen.queryByText('В полной истории отчёта нет.')).not.toBeInTheDocument();
});

it('drops entered text and results on owner change, and hides the tool and rows on access denial', async () => {
  const showError = vi.spyOn(toast, 'error');
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockResolvedValueOnce(savedPage())
    .mockResolvedValueOnce(emptyPage)
    .mockRejectedValueOnce(new ScanAccessError(403));
  const { changeOwner } = mountList(listPage);
  fireEvent.change(await openVerifier(), { target: { value: amd64 } });
  fireEvent.click(submit());
  expect(screen.getByRole('link', { name: 'Открыть отчёт — строка 1' })).toBeVisible();

  changeOwner();
  await screen.findByRole('heading', { name: 'Проверок пока нет' });
  expect(await openVerifier()).toHaveValue('');
  expect(screen.queryByRole('list', { name: resultList })).not.toBeInTheDocument();

  fireEvent.change(textarea(), { target: { value: arm64 } });
  fireEvent.click(submit());
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
  await waitFor(() => expect(showError.mock.lastCall?.[0]).toBe('Нет доступа к проверкам'));
  expect(screen.queryByText(listTrigger)).not.toBeInTheDocument();
  expect(screen.queryByText(arm64)).not.toBeInTheDocument();
});

it('preserves an oversized paste, rejects it and clears feedback on edit', async () => {
  const user = userEvent.setup();
  mountList(vi.fn().mockResolvedValue(savedPage()));
  const field = await openVerifier();
  await user.click(field);
  await user.paste(amd64.padEnd(MAX_RELEASE_INPUT_LENGTH + 50, ' '));
  expect(field.value).toHaveLength(MAX_RELEASE_INPUT_LENGTH + 50);
  await user.click(submit());
  expect(screen.getByText(/Сократите ввод до 4096 символов/)).toBeVisible();
  expect(screen.queryByRole('list', { name: resultList })).not.toBeInTheDocument();
  fireEvent.change(field, { target: { value: amd64 } });
  expect(field).not.toHaveAttribute('aria-invalid');
  expect(screen.queryByText(/Сократите ввод/)).not.toBeInTheDocument();
});

it('keeps the release verifier out of the demo history', async () => {
  const listPage = vi.fn<NonNullable<ScanTransport['listPage']>>();
  mountList(listPage, true);
  await screen.findByRole('button', { name: 'Обновить список' });
  expect(screen.queryByText(listTrigger)).not.toBeInTheDocument();
  expect(screen.queryByText(coverageTrigger)).not.toBeInTheDocument();
  expect(listPage).not.toHaveBeenCalled();
});

const coverageTrigger = 'Сверить охват релиза';
const coverageInput = () => screen.getByRole('textbox', { name: 'Сервисы и требуемые проверки' });
const coverageSubmit = () => screen.getByRole('button', { name: 'Сверить охват' });
const coverageResults = 'Охват сервисов релиза';
const laterId = '00000000-0000-4000-8000-000000000002';

function coveragePage(scanId = exactId, nextCursor: string | null = null) {
  return parseCurrentList({
    scans: [{ scanId, state: 'partial', targetLabel: image, digest, platform: 'linux/amd64' }],
    nextCursor,
  });
}

function coverageStatus(scanId = exactId, secretRequested = true) {
  const sbom = { check: 'sbom', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_TIMEOUT' };
  const secret = {
    check: 'secret',
    coverage: 'image',
    outcome: 'checked',
    findingCount: 1,
    errorCode: null,
    scannerVersion: null,
  };

  return parseCurrentStatus({
    scanId,
    state: 'partial',
    digest,
    platform: 'linux/amd64',
    imageReference: image,
    profile: PUBLIC_IMAGE_PROFILE,
    checks: secretRequested ? ['secret', 'sbom'] : ['sbom'],
    perCheck: secretRequested ? { secret, sbom } : { sbom },
    result: null,
  });
}

async function openCoverage() {
  await userEvent.click(await screen.findByText(coverageTrigger));

  return coverageInput();
}

it('keeps duplicates as two matching lines pointing to the same report', async () => {
  mountList(vi.fn().mockResolvedValue(savedPage()));
  fireEvent.change(await openVerifier(), { target: { value: `${amd64}\n${amd64}` } });
  fireEvent.click(submit());
  expect(screen.getByText(/Строк с точным совпадением: 2/)).toBeVisible();
  const links = within(screen.getByRole('list', { name: resultList })).getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual([`/scans/${exactId}`, `/scans/${exactId}`]);
});

it('keeps the full check code after shortening an oversized manifest and gives specific field errors', async () => {
  const user = userEvent.setup();
  const { get } = mountList(vi.fn().mockResolvedValue(coveragePage()));
  const field = await openCoverage();
  const last = `api_ ${amd64} vuln-node`;
  const oversized = last.padStart(MAX_RELEASE_INPUT_LENGTH + 6, '\n');
  await user.click(field);
  await user.paste(oversized);
  expect(field).toHaveValue(oversized);
  fireEvent.click(coverageSubmit());
  expect(field.nextElementSibling).toHaveTextContent(/4096/);
  for (const [value, message] of [
    [`_api ${amd64} sbom`, /с буквы или цифры/],
    [`api_ ${amd64} sbom, vuln`, /уберите пробелы.*sbom,vuln/],
  ] as const) {
    fireEvent.change(field, { target: { value } });
    fireEvent.click(coverageSubmit());
    expect(field).toHaveAccessibleDescription(message);
    expect(field.nextElementSibling).toHaveTextContent(message);
  }
  expect(get).not.toHaveBeenCalled();
  get.mockResolvedValue(coverageStatus());
  fireEvent.change(field, { target: { value: last } });
  fireEvent.click(coverageSubmit());
  expect(await screen.findByText('CVE пакетов Node.js')).toBeVisible();
  expect(get).toHaveBeenCalledTimes(1);
});

it('reports unreadable statuses as unknown and offers an explicit retry', async () => {
  const notify = vi.spyOn(toast, 'error');
  const get = vi
    .fn<ScanTransport['get']>()
    .mockRejectedValueOnce(new Error('500'))
    .mockResolvedValue(coverageStatus());
  mountList(vi.fn().mockResolvedValue(coveragePage()), false, get);
  fireEvent.change(await openCoverage(), { target: { value: `api ${amd64} secret` } });
  fireEvent.click(coverageSubmit());
  expect(await screen.findByText('Неизвестно: 1')).toBeVisible();
  expect(screen.queryByText(/0 из 1/)).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(1);
  const action = notify.mock.lastCall?.[1]?.action;

  if (!action || typeof action !== 'object' || !('onClick' in action)) {
    throw new Error('Missing retry');
  }

  expect(action.label).toBe('Повторить');
  await act(async () => action.onClick({} as React.MouseEvent<HTMLButtonElement>));
  expect(await screen.findByText('Выполнено проверок: 1 из 1.')).toBeVisible();
  expect(get).toHaveBeenCalledTimes(2);
});

it('states a shared platform mismatch once and keeps each check outcome', async () => {
  const { get } = mountList(vi.fn().mockResolvedValue(coveragePage()));
  fireEvent.change(await openCoverage(), {
    target: { value: `api ${arm64} secret,sbom,vuln,config,vuln-os,vuln-node` },
  });
  fireEvent.click(coverageSubmit());
  const service = within(await screen.findByRole('region', { name: 'Сервис api, строка 1' }));
  expect(service.getByText(/Отчёт для другой платформы: linux\/amd64/)).toBeVisible();
  expect(service.getAllByText('Неизвестно')).toHaveLength(6);
  expect(get).not.toHaveBeenCalled();
});

it('reads only on explicit coverage submission, deduplicates targets, and links a saved report for each outcome', async () => {
  const listPage = vi.fn<NonNullable<ScanTransport['listPage']>>().mockResolvedValue(coveragePage());
  let finish!: (status: ScanStatus) => void;
  const get = vi.fn<ScanTransport['get']>().mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { create, list } = mountList(listPage, false, get);
  const field = await openCoverage();
  fireEvent.change(field, { target: { value: `api ${amd64} secret\nworker ${amd64} unknown-check` } });
  fireEvent.click(coverageSubmit());
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(get).not.toHaveBeenCalled();

  fireEvent.change(field, { target: { value: `api ${amd64} secret,sbom,vuln\nworker ${amd64} secret` } });
  expect(get).not.toHaveBeenCalled();
  const user = userEvent.setup();
  await user.click(field);
  await user.tab();
  expect(coverageSubmit()).toHaveFocus();
  await user.keyboard('{Enter}{Enter}');
  expect(coverageSubmit()).toHaveFocus();
  expect(coverageSubmit()).toHaveAttribute('aria-disabled', 'true');
  expect(get).toHaveBeenCalledExactlyOnceWith(exactId, expect.any(AbortSignal));
  await act(async () => finish(coverageStatus()));

  const api = within(await screen.findByRole('region', { name: 'Сервис api, строка 1' }));
  expect(api.getByText('Выполнено')).toBeVisible();
  expect(api.getByText('Не запрашивалось')).toBeVisible();
  expect(api.getByText('Неизвестно')).toBeVisible();
  expect(api.getByText(/Превышено время выполнения проверки/)).toBeVisible();
  const sources = api.getAllByRole('link');
  expect(sources).toHaveLength(3);
  for (const link of sources) {
    expect(link).toHaveAttribute('href', `/scans/${exactId}`);
    expect(link).toHaveAccessibleName(/^Отчёт: Частичный результат — api, .*linux\/amd64/);
  }
  expect(screen.getByText('Выполнено: 2 · Не запрашивалось: 1 · Неизвестно: 1')).toBeVisible();
  expect(coverageSubmit()).toHaveFocus();
  expect(listPage).toHaveBeenCalledTimes(1);
  expect(create).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
});

it('leaves an incomplete absence unknown and waits for explicit resubmission when a new candidate appears', async () => {
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockResolvedValueOnce(coveragePage(exactId, '2:1'))
    .mockResolvedValueOnce(coveragePage(laterId));
  const get = vi
    .fn<ScanTransport['get']>()
    .mockImplementation(async (id) => coverageStatus(id, id === laterId));
  mountList(listPage, false, get);
  fireEvent.change(await openCoverage(), { target: { value: `api ${amd64} secret` } });
  fireEvent.click(coverageSubmit());
  let results = within(await screen.findByRole('region', { name: coverageResults }));
  expect(results.getByText('Неизвестно')).toBeVisible();
  expect(results.getByText('История неполная.')).toBeVisible();
  expect(
    results.getByText(/В прочитанных отчётах проверка не запрашивалась/, { selector: 'dd' }),
  ).toBeVisible();
  expect(listPage.mock.calls.map(([cursor]) => cursor)).toEqual([undefined]);

  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await screen.findByText(/Список отчётов изменился/)).toBeVisible();
  expect(screen.queryByRole('region', { name: coverageResults })).not.toBeInTheDocument();
  expect(get.mock.calls.map(([id]) => id)).toEqual([exactId]);
  fireEvent.click(coverageSubmit());
  results = within(await screen.findByRole('region', { name: coverageResults }));
  expect(results.getByText('Выполнено')).toBeVisible();
  expect(results.getByRole('link')).toHaveAttribute('href', `/scans/${laterId}`);
  expect(get.mock.calls.map(([id]) => id)).toEqual([exactId, exactId, laterId]);
});

it('aborts on edit and owner change without publishing late coverage results', async () => {
  const listPage = vi
    .fn<NonNullable<ScanTransport['listPage']>>()
    .mockResolvedValueOnce(coveragePage())
    .mockResolvedValueOnce(emptyPage);
  const finish: Array<(status: ScanStatus) => void> = [];
  const get = vi
    .fn<ScanTransport['get']>()
    .mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
  const { changeOwner } = mountList(listPage, false, get);
  const field = await openCoverage();
  fireEvent.change(field, { target: { value: `api ${amd64} secret` } });
  fireEvent.click(coverageSubmit());
  fireEvent.change(field, { target: { value: `worker ${amd64} secret` } });
  expect(get.mock.calls[0][1]?.aborted).toBe(true);
  fireEvent.click(coverageSubmit());
  await act(async () => finish[0](coverageStatus()));
  expect(coverageSubmit()).toHaveAttribute('aria-disabled', 'true');
  expect(screen.queryByRole('region', { name: coverageResults })).not.toBeInTheDocument();

  changeOwner();
  expect(get.mock.calls[1][1]?.aborted).toBe(true);
  await act(async () => finish[1](coverageStatus()));
  expect(await openCoverage()).toHaveValue('');
  expect(screen.queryByRole('region', { name: coverageResults })).not.toBeInTheDocument();
});

it('cancels an in-flight coverage read on collapse and does not reread on reopen', async () => {
  const user = userEvent.setup();
  let finish!: (status: ScanStatus) => void;
  const pending = new Promise<ScanStatus>((resolve) => {
    finish = resolve;
  });
  const get = vi.fn<ScanTransport['get']>().mockReturnValue(pending);
  mountList(vi.fn().mockResolvedValue(coveragePage()), false, get);
  fireEvent.change(await openCoverage(), { target: { value: `api ${amd64} secret` } });
  await user.click(coverageSubmit());
  await user.click(screen.getByText(coverageTrigger));
  await waitFor(() => expect(get.mock.calls[0][1]?.aborted).toBe(true));
  await act(async () => finish(coverageStatus()));
  expect(await openCoverage()).toHaveValue(`api ${amd64} secret`);
  expect(screen.queryByRole('region', { name: coverageResults })).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(1);
});

it('cancels the peer read and clears the draft on denied coverage access', async () => {
  const showError = vi.spyOn(toast, 'error');
  const listPage = vi.fn<NonNullable<ScanTransport['listPage']>>().mockResolvedValue({
    scans: [...coveragePage().scans, ...coveragePage(laterId).scans],
    nextCursor: null,
  });
  let finish!: (status: ScanStatus) => void;
  const get = vi
    .fn<ScanTransport['get']>()
    .mockRejectedValueOnce(new ScanAccessError(403))
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
  mountList(listPage, false, get);
  const field = await openCoverage();
  fireEvent.change(field, { target: { value: `api ${amd64} secret` } });
  fireEvent.click(coverageSubmit());
  expect(await screen.findByRole('button', { name: 'Отчёты недоступны' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(showError).toHaveBeenCalledWith('Нет доступа к отчётам.', { id: 'scan-release-coverage' });
  expect(get.mock.calls[1][1]?.aborted).toBe(true);
  expect(field).toBeDisabled();
  expect(field).toHaveValue('');
  await act(async () => finish(coverageStatus(laterId)));
  expect(screen.queryByRole('region', { name: coverageResults })).not.toBeInTheDocument();
});
