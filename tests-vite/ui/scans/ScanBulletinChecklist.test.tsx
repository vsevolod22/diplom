import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScanBulletinChecklist } from '@/features/scan-bulletin-checklist';
import {
  bulletinStorageKey,
  makeBulletinSheet,
  type BulletinDraft,
} from '@/features/scan-bulletin-checklist/scanBulletinChecklistModel';
import type { PackageQuery } from '@/features/saved-package-lookup/query';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { normalizeReportQuery } from '@/shared/api/scans/reportView';
import type { ScanSbom, ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const repository = 'registry-1.docker.io/synthetic/bulletin-test';
const image = (suffix: string) => `${repository}@sha256:${'a'.repeat(63)}${suffix}`;
const platform = 'linux/amd64';
const checkedAt = '2026-01-02T03:04:00Z';
const query = { ecosystem: 'apk', name: 'synthetic-pkg', version: '1.2-r0' } satisfies PackageQuery;
const draft = { query, images: [{ image: image('0'), platform }] } satisfies BulletinDraft;
const nextDraft = {
  query: { ...query, name: 'other-synthetic-pkg' },
  images: [{ image: image('f'), platform }],
};
const storageKey = bulletinStorageKey('owner-a');

function scan(scanId: string, suffix: string): ScanSummary {
  const targetLabel = image(suffix);

  return {
    scanId,
    targetLabel,
    state: 'completed',
    digest: targetLabel.split('@')[1],
    platform,
    createdAt: checkedAt,
  };
}

const exactScan = scan('exact', '1');

function fixture(reports: [ScanSummary, PackageQuery[] | null][]) {
  const statuses = new Map<string, ScanStatus>();
  const sboms = new Map<string, ScanSbom>();
  for (const [summary, components] of reports) {
    const status: ScanStatus = { ...summary, imageReference: summary.targetLabel };

    if (components) {
      const componentCount = components.length;
      const metadata = {
        outcome: 'checked',
        coverage: 'image',
        scannerVersion: 'synthetic',
        checkedAt,
        componentCount,
      } as const;
      status.perCheck = { sbom: { check: 'sbom', ...metadata } };
      sboms.set(summary.scanId, {
        ...metadata,
        image: summary.targetLabel,
        platform,
        components,
        nextCursor: null,
        os: { name: 'alpine', version: '3.20' },
        page: {
          version: 1,
          offset: 0,
          returnedCount: componentCount,
          totalCount: componentCount,
          matchedCount: componentCount,
          ...normalizeReportQuery('sbom', { view: 'report-v1', limit: 50 }),
        },
      });
    }

    statuses.set(summary.scanId, status);
  }

  return {
    kind: 'live',
    capabilities: { list: true, create: true, cancel: false, events: false },
    list: vi.fn<ScanTransport['list']>().mockRejectedValue(new Error('Must not list')),
    create: vi.fn<ScanTransport['create']>().mockRejectedValue(new Error('Must not create')),
    cancel: vi.fn<ScanTransport['cancel']>().mockRejectedValue(new Error('Must not cancel')),
    results: vi.fn<ScanTransport['results']>().mockRejectedValue(new Error('Must not read secrets')),
    vuln: vi.fn<ScanTransport['vuln']>().mockRejectedValue(new Error('Must not read vulnerabilities')),
    get: vi.fn<ScanTransport['get']>(async (id) => {
      const status = statuses.get(id);

      if (!status) {
        throw new Error('Unexpected report');
      }

      return status;
    }),
    sbom: vi.fn<ScanTransport['sbom']>(async (id) => {
      const sbom = sboms.get(id);

      if (!sbom) {
        throw new Error('Unexpected SBOM');
      }

      return sbom;
    }),
  } satisfies ScanTransport;
}

type TestProps = React.ComponentProps<typeof ScanBulletinChecklist>;
function view(transport: ScanTransport, props: Partial<TestProps> = {}) {
  return (
    <MemoryRouter>
      <ScanBulletinChecklist
        owner="owner-a"
        demo={false}
        scans={[exactScan]}
        transport={transport}
        scope={['scans', 1, 'owner-a']}
        draft={draft}
        {...props}
      />
    </MemoryRouter>
  );
}

function button(name: string) {
  return screen.getByRole('button', { name });
}

function row(number: number) {
  return within(screen.getByRole('list', { name: 'Исходные образы и новые цели' })).getAllByRole('listitem')[
    number - 1
  ];
}

async function confirm(user: ReturnType<typeof userEvent.setup>, label = 'Подтвердить сохранение') {
  const dialog = within(await screen.findByRole('alertdialog'));

  return user.click(dialog.getByRole('button', { name: label }));
}

async function importDraft(user: ReturnType<typeof userEvent.setup>) {
  await user.click(button('Сохранить черновик как лист'));
  await confirm(user);
}

async function choose(number: number, name: string | RegExp, user: ReturnType<typeof userEvent.setup>) {
  const select = screen.getByRole('combobox', { name: `Новый образ, строка ${number}` });

  if (typeof name === 'string') {
    return chooseScanSelect(select, name, user);
  }

  await user.click(select);
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name }));
}

function deferStatus() {
  let resolve!: (status: ScanStatus) => void;
  const promise = new Promise<ScanStatus>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('ScanBulletinChecklist', () => {
  it('keeps the imported draft separate until confirmation, persists only one sheet, and confirms deletion', async () => {
    const saved = vi.spyOn(toast, 'success');
    const user = userEvent.setup({ skipHover: true });
    const transport = fixture([]);
    window.localStorage.setItem(storageKey, JSON.stringify(makeBulletinSheet(draft)));
    const editor = render(view(transport, { draft: nextDraft }));
    const current = () => within(screen.getByRole('region', { name: 'Текущий лист' }));
    expect(current().getByText(query.name)).toBeVisible();
    expect(screen.getByRole('list', { name: 'Исходные образы черновика' })).toHaveTextContent(image('f'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    const replace = button('Заменить лист черновиком');
    replace.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      'Прежний лист и его назначения будут заменены.',
    );
    expect(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Отмена' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(replace).toHaveFocus());
    expect(JSON.parse(window.localStorage.getItem(storageKey) ?? '').query).toEqual(query);

    await user.click(replace);
    await confirm(user);
    expect(current().getByText(nextDraft.query.name)).toBeVisible();
    expect(current().getByText(image('f'))).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Черновик из проверки состава релиза' }),
    ).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(storageKey) ?? '')).toEqual(makeBulletinSheet(nextDraft));
    expect(transport.get).not.toHaveBeenCalled();

    editor.unmount();
    render(view(transport, { draft: null }));
    expect(current().getByText(image('f'))).toBeVisible();
    await user.click(button('Удалить лист'));
    expect(window.localStorage.getItem(storageKey)).not.toBeNull();
    await confirm(user, 'Подтвердить удаление');
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(saved).toHaveBeenCalledWith('Лист удалён.', expect.objectContaining({ id: 'bulletin-storage' }));
    expect(screen.queryByText('Лист удалён.')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Текущий лист' })).not.toBeInTheDocument();
  });

  it('rejects invalid local records without showing payloads or fetching anything', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ ...makeBulletinSheet(draft), version: 9, query: { ...query, name: '<bad-record>' } }),
    );
    const transport = fixture([]);
    render(view(transport, { draft: null }));
    expect(screen.getByRole('alert')).toHaveTextContent('Формат сохранённого листа не распознан');
    expect(screen.queryByText('<bad-record>')).not.toBeInTheDocument();
    expect(transport.get).not.toHaveBeenCalled();
    await user.click(button('Удалить лист'));
    await confirm(user, 'Подтвердить удаление');
    expect(window.localStorage.getItem(storageKey)).toBeNull();
  });

  it('does not touch storage in demo, and does not carry a received draft to another owner', async () => {
    const saved = vi.spyOn(toast, 'success');
    const user = userEvent.setup();
    const transport = fixture([]);
    const stored = JSON.stringify(makeBulletinSheet(nextDraft));
    window.localStorage.setItem(storageKey, stored);
    const read = vi.spyOn(Storage.prototype, 'getItem');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const editor = render(view(transport, { demo: true }));
    await importDraft(user);
    expect(saved).toHaveBeenCalledWith('Лист сохранён до выхода с этой страницы.', expect.any(Object));
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    editor.rerender(view(transport, { demo: true, owner: 'owner-b' }));
    expect(screen.queryByRole('heading', { name: 'Лист перепроверки пакета' })).not.toBeInTheDocument();
    expect(screen.queryByText(query.name)).not.toBeInTheDocument();
    editor.rerender(view(transport, { demo: true }));
    expect(screen.queryByRole('heading', { name: 'Лист перепроверки пакета' })).not.toBeInTheDocument();
    editor.rerender(view(transport, { draft: null }));
    expect(screen.getByText(nextDraft.query.name)).toBeVisible();
    expect(window.localStorage.getItem(storageKey)).toBe(stored);
  });

  it('offers only eligible history, checks by explicit action, preserves ordering and distinguishes all four outcomes', async () => {
    const user = userEvent.setup({ skipHover: true });
    const duplicate = scan('same-new-digest', '1');
    const changed = scan('changed', '2');
    const absent = scan('absent', '3');
    const noSbom = scan('no-sbom', '4');
    const transport = fixture([
      [exactScan, [query, { ...query, version: '2.0' }]],
      [changed, [{ ...query, version: '3.0' }]],
      [
        absent,
        [
          { ...query, name: 'unrelated-package' },
          { ...query, ecosystem: 'npm' },
        ],
      ],
      [noSbom, null],
    ]);
    const scans = [
      exactScan,
      duplicate,
      changed,
      absent,
      noSbom,
      scan('same-original-digest', '0'),
      { ...scan('wrong-repo', '1'), targetLabel: image('1').replace('bulletin-test', 'other') },
      { ...scan('inconsistent', '7'), targetLabel: image('1') },
      { ...scan('tag-only', '1'), targetLabel: `${repository}:latest` },
      { ...scan('other-platform', '1'), platform: 'linux/arm64' },
      { ...scan('running', '1'), state: 'running' as const },
    ];
    render(
      view(transport, {
        scans,
        draft: {
          query,
          images: [
            draft.images[0],
            { image: image('0'), platform: 'linux/arm64' },
            draft.images[0],
            draft.images[0],
            draft.images[0],
          ],
        },
      }),
    );
    await importDraft(user);
    const first = screen.getByRole('combobox', { name: 'Новый образ, строка 1' });
    first.focus();
    await user.keyboard('{Enter}');
    const options = within(await screen.findByRole('listbox'));
    expect(options.getAllByRole('option')).toHaveLength(7);
    expect(options.getByRole('option', { name: /проверка same-new-digest$/ })).toHaveTextContent(
      exactScan.digest ?? '',
    );
    const exactOption = options.getByRole('option', { name: /проверка exact$/ });
    exactOption.focus();
    await user.keyboard('{Enter}');
    expect(first).toHaveFocus();
    await choose(3, /проверка changed$/, user);
    await choose(4, /проверка absent$/, user);
    await choose(5, /проверка no-sbom$/, user);
    expect(transport.get).not.toHaveBeenCalled();
    const recheck = button('Перепроверить SBOM');
    await user.click(recheck);
    expect(await within(row(1)).findByText('Версия найдена в новом образе')).toBeVisible();
    expect(screen.queryByText('Эта версия осталась')).not.toBeInTheDocument();
    expect(within(row(1)).queryByText('Обнаружена другая версия')).not.toBeInTheDocument();
    expect(within(row(1)).getByText(/UTC/, { selector: 'time' })).toHaveAttribute('datetime', checkedAt);
    expect(within(row(1)).getByRole('link')).toHaveAttribute('href', '/scans/exact');
    expect(within(row(2)).getByText('Повторно не проверено')).toBeVisible();
    expect(within(row(3)).getByText('Обнаружена другая версия')).toBeVisible();
    expect(within(row(3)).getByText('3.0')).toBeVisible();
    expect(within(row(4)).getByText('Пакет не найден в проверенном SBOM')).toBeVisible();
    expect(within(row(5)).getByText('Повторно не проверено')).toBeVisible();
    expect(transport.get.mock.calls.map(([id]) => id)).toEqual(['exact', 'changed', 'absent', 'no-sbom']);
    expect(transport.list).not.toHaveBeenCalled();
    expect(transport.create).not.toHaveBeenCalled();
    expect(recheck).toHaveFocus();

    await user.click(button('Сохранить назначения'));
    await confirm(user);
    expect(JSON.parse(window.localStorage.getItem(storageKey) ?? '').rows[0].target).toEqual({
      image: image('1'),
      scanId: 'exact',
    });
    expect(window.localStorage.getItem(storageKey)).not.toContain(checkedAt);
    cleanup();
    render(view(transport, { scans, draft: null }));
    expect(within(row(1)).getByText('Повторно не проверено')).toBeVisible();
    expect(within(row(1)).queryByRole('link')).not.toBeInTheDocument();
  });

  it('validates manual input, does not fetch by digest when it is missing, and aborts on editing', async () => {
    const user = userEvent.setup({ skipHover: true });
    const transport = fixture([[exactScan, [query]]]);
    const editor = render(view(transport, { scans: [] }));
    await importDraft(user);
    await choose(1, 'Ввести точный образ вручную', user);
    const input = screen.getByRole('textbox', { name: 'Точная ссылка на новый образ, строка 1' });
    await user.click(input);
    await user.paste(image('0'));
    await user.click(button('Назначить образ'));
    expect(input).toBeInvalid();
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.paste(image('1'));
    await user.click(button('Назначить образ'));
    expect(input).not.toBeInvalid();
    expect(within(row(1)).getByText(/Точный отчёт не виден/)).toBeVisible();
    await user.click(button('Перепроверить SBOM'));
    expect(transport.get).not.toHaveBeenCalled();

    editor.rerender(view(transport));
    const pending = deferStatus();
    transport.get.mockImplementationOnce(() => pending.promise);
    const verify = button('Перепроверить SBOM');
    await user.click(verify);
    expect(verify).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(transport.get).toHaveBeenCalledTimes(1);
    await user.clear(input);
    expect(transport.get.mock.calls[0][1]?.aborted).toBe(true);
    await act(async () => pending.resolve({ ...exactScan, imageReference: exactScan.targetLabel }));
    expect(transport.sbom).not.toHaveBeenCalled();
    expect(screen.getByText('Повторно не проверено')).toBeVisible();
  });

  it('keeps verified SBOM evidence when the same manual target is assigned again', async () => {
    const user = userEvent.setup({ skipHover: true });
    const transport = fixture([[exactScan, [query]]]);
    render(view(transport));
    await importDraft(user);
    await choose(1, 'Ввести точный образ вручную', user);
    const input = screen.getByRole('textbox', { name: 'Точная ссылка на новый образ, строка 1' });
    await user.click(input);
    await user.paste(exactScan.targetLabel);
    const assign = button('Назначить образ');
    await user.click(assign);
    await user.click(button('Перепроверить SBOM'));
    expect(await within(row(1)).findByText('Версия найдена в новом образе')).toBeVisible();
    await user.click(button('Сохранить назначения'));
    await confirm(user);
    await user.click(assign);
    expect(within(row(1)).getByText('Версия найдена в новом образе')).toBeVisible();
    expect(within(row(1)).getByRole('link')).toHaveAttribute('href', '/scans/exact');
    expect(transport.sbom).toHaveBeenCalledTimes(1);
  });

  it('aborts on owner changes and fails closed on scope and access changes', async () => {
    const user = userEvent.setup({ skipHover: true });
    const transport = fixture([[exactScan, [query]]]);
    const editor = render(view(transport));
    await importDraft(user);
    await choose(1, /проверка exact$/, user);
    await user.click(button('Сохранить назначения'));
    await confirm(user);
    const pending = deferStatus();
    transport.get.mockImplementationOnce(() => pending.promise);
    await user.click(button('Перепроверить SBOM'));
    editor.rerender(view(transport, { owner: 'owner-b', scope: ['scans', 2, 'owner-b'] }));
    expect(transport.get.mock.calls[0][1]?.aborted).toBe(true);
    await act(async () => pending.resolve(exactScan));
    expect(screen.queryByRole('heading', { name: 'Лист перепроверки пакета' })).not.toBeInTheDocument();
    expect(transport.sbom).not.toHaveBeenCalled();
    editor.rerender(view(transport, { scope: ['scans', 3, 'owner-a'], draft: null }));
    await user.click(button('Перепроверить SBOM'));
    expect(await screen.findByText('Версия найдена в новом образе')).toBeVisible();
    editor.rerender(view(transport, { scope: ['scans', 4, 'owner-a'], draft: null }));
    expect(screen.queryByText('Версия найдена в новом образе')).not.toBeInTheDocument();
    const error = vi.spyOn(toast, 'error');
    transport.get.mockRejectedValueOnce(new ScanAccessError(403));
    await user.click(button('Перепроверить SBOM'));
    await waitFor(() =>
      expect(error).toHaveBeenCalledWith(expect.stringContaining('Не удалось завершить перепроверку')),
    );
    expect(screen.getByText('Повторно не проверено')).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('refuses deletion when another tab replaced the sheet after opening the dialog', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(storageKey, JSON.stringify(makeBulletinSheet(draft)));
    render(view(fixture([]), { draft: null }));
    await user.click(button('Удалить лист'));
    const replacement = JSON.stringify(makeBulletinSheet(nextDraft));
    window.localStorage.setItem(storageKey, replacement);
    await confirm(user, 'Подтвердить удаление');
    expect(window.localStorage.getItem(storageKey)).toBe(replacement);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(nextDraft.query.name);
    await user.click(button('Загрузить сохранённую версию'));
    expect(screen.getByText(nextDraft.query.name)).toBeVisible();
    expect(window.localStorage.getItem(storageKey)).toBe(replacement);
  });

  it('requires fresh confirmation for a conflicting row, including further changes during confirmation', async () => {
    const user = userEvent.setup();
    const saved = makeBulletinSheet(draft)!;
    window.localStorage.setItem(storageKey, JSON.stringify(saved));
    render(view(fixture([]), { draft: null }));
    await choose(1, /проверка exact$/, user);
    saved.rows[0].target = { image: image('2'), scanId: null };
    window.localStorage.setItem(storageKey, JSON.stringify(saved));
    await user.click(button('Сохранить назначения'));
    await confirm(user);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Конфликт назначений в строках: 1');
    await user.click(button('Отмена'));
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toEqual(saved);
    await user.click(button('Сохранить назначения'));
    await confirm(user);
    saved.rows[0].target = { image: image('3'), scanId: null };
    window.localStorage.setItem(storageKey, JSON.stringify(saved));
    await confirm(user, 'Сохранить мои назначения');
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toEqual(saved);
    await confirm(user, 'Сохранить мои назначения');
    expect(JSON.parse(window.localStorage.getItem(storageKey)!).rows[0].target).toEqual({
      image: exactScan.targetLabel,
      scanId: exactScan.scanId,
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('does not replace another tab’s new sheet with an unreviewed draft', async () => {
    const user = userEvent.setup();
    render(view(fixture([])));
    await user.click(button('Сохранить черновик как лист'));
    const saved = JSON.stringify(makeBulletinSheet(nextDraft));
    window.localStorage.setItem(storageKey, saved);
    await confirm(user);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(nextDraft.query.name);
    await user.click(button('Загрузить сохранённую версию'));
    expect(screen.getByRole('region', { name: 'Текущий лист' })).toHaveTextContent(nextDraft.query.name);
    expect(screen.getByRole('list', { name: 'Исходные образы черновика' })).toHaveTextContent(image('0'));
    expect(window.localStorage.getItem(storageKey)).toBe(saved);
  });

  it('keeps independently edited rows, shares a single read and retains evidence during manual entry', async () => {
    const user = userEvent.setup();
    const pair = { ...draft, images: [...draft.images, ...nextDraft.images] };
    const saved = makeBulletinSheet(pair)!;
    window.localStorage.setItem(storageKey, JSON.stringify(saved));
    const transport = fixture([[exactScan, [query]]]);
    render(view(transport, { draft: null }));
    await choose(1, /проверка exact$/, user);
    saved.rows[1].target = { image: image('1'), scanId: 'exact' };
    window.localStorage.setItem(storageKey, JSON.stringify(saved));
    await user.click(button('Сохранить назначения'));
    await confirm(user);
    saved.rows[0].target = saved.rows[1].target;
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toEqual(saved);
    await user.click(button('Перепроверить SBOM'));
    expect(await screen.findByText('Состав всех образов подтверждён')).toBeVisible();
    expect(transport.sbom).toHaveBeenCalledTimes(1);
    await choose(2, 'Ввести точный образ вручную', user);
    const input = within(row(2)).getByRole('textbox');
    await user.clear(input);
    await user.paste(exactScan.digest!);
    await user.click(button('Назначить образ'));
    expect(input).toHaveAccessibleDescription(/Укажите полную ссылку/);
    expect(within(row(1)).getByRole('link')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Сохранить назначения' })).not.toBeInTheDocument();
    await choose(1, 'Новый образ не назначен', user);
    expect(button('Сохранить назначения')).toBeVisible();
    await choose(1, /проверка exact$/, user);
    expect(screen.queryByText('Есть несохранённые назначения.')).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toEqual(saved);
  });

  it('can reopen a postponed draft without replacing an existing sheet', async () => {
    const user = userEvent.setup();
    const stored = JSON.stringify(makeBulletinSheet(draft));
    window.localStorage.setItem(storageKey, stored);
    render(view(fixture([]), { draft: nextDraft }));
    await user.click(button('Отложить черновик'));
    expect(screen.queryByText(image('f'))).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Открыть черновик:/ }));
    expect(screen.getByText(image('f'))).toBeVisible();
    expect(window.localStorage.getItem(storageKey)).toBe(stored);
  });
});
