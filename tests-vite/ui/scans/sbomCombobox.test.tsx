import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { ScanReportSections } from '@/features/scans/report/sections';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { normalizeReportQuery } from '@/shared/api/scans/reportView';
import type { ScanSbom, ScanTransport } from '@/shared/api/scans/scanTransport';
import { checkedAt, image, sbomRows, status } from './reportViewSynthetic';
import { chooseScanSelect } from './scanSelectTestUtils';

const rows = sbomRows.map((row, index) =>
  index === 1 ? { ...row, name: sbomRows[0].name, version: '2.0-r2' } : row,
);
const cursor = 'opaque:25/+==';

function fixture() {
  const sbom = vi.fn<ScanTransport['sbom']>(async (_, next, _signal, query): Promise<ScanSbom> => {
    const normalized = normalizeReportQuery('sbom', query ?? { view: 'report-v1' });
    const { limit, filters } = normalized;
    const matches = rows.filter(
      (row) =>
        (!filters.name || row.name.includes(filters.name)) &&
        (!filters.ecosystem || row.ecosystem === filters.ecosystem),
    );
    const offset = next === cursor ? limit : 0;
    const components = matches.slice(offset, offset + limit);

    return {
      outcome: 'checked',
      coverage: 'image',
      image,
      platform: 'linux/amd64',
      checkedAt,
      scannerVersion: 'synthetic',
      os: { name: 'alpine', version: '3.0' },
      componentCount: rows.length,
      components,
      nextCursor: offset + limit < matches.length ? cursor : null,
      page: {
        ...normalized,
        version: 1,
        offset,
        returnedCount: components.length,
        totalCount: rows.length,
        matchedCount: matches.length,
      },
    };
  });

  return sbom;
}

async function mount(sbom = fixture()) {
  const user = userEvent.setup();
  const transport: ScanTransport = { ...unavailableScanTransport, kind: 'live', sbom };
  render(
    <ScanReportSections
      status={{ ...status, checks: ['sbom'] }}
      transport={transport}
      scope={['sbom-combobox-fixture']}
      demo={false}
      filter="all"
      onResetFilter={() => {}}
    />,
  );
  const section = within(screen.getByLabelText('Пакеты SBOM'));
  await user.click(section.getByText('Пакеты образа (SBOM)', { selector: 'summary' }));
  await user.click(section.getByText('Фильтры и сортировка · Пакеты'));
  await section.findByText('Страница 1');
  const input = section.getByRole('combobox', { name: 'Название пакета' });

  return { user, section, input, sbom };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('opens on focus and click, narrows package/version pairs, and selects without applying a server filter', async () => {
  const { user, section, input, sbom } = await mount();
  await user.tab(); // Page size
  await user.tab(); // Sort
  await user.tab(); // Ecosystem
  await user.tab(); // Package search
  expect(input).toHaveFocus();
  const list = section.getByRole('listbox', { name: 'Пакеты на текущей странице' });
  expect(input).toHaveAttribute('aria-controls', list.id);
  expect(within(list).getAllByRole('option')).toHaveLength(25);
  expect(within(list).queryByRole('option', { name: /package-29/ })).not.toBeInTheDocument();

  await user.type(input, 'PACKAGE-00 2.0');
  const option = within(list).getByRole('option', { name: 'package-00 · версия 2.0-r2 · apk' });
  expect(within(list).getAllByRole('option')).toEqual([option]);
  await user.keyboard('{ArrowDown}');
  expect(input).toHaveAttribute('aria-activedescendant', option.id);
  await user.keyboard('{Escape}');
  expect(input).toHaveFocus();
  expect(input).toHaveValue('PACKAGE-00 2.0');
  expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(input).not.toHaveAttribute('aria-activedescendant');

  await user.click(input);
  expect(input).toHaveAttribute('aria-expanded', 'true');
  await user.keyboard('{ArrowUp}{Enter}');
  expect(input).toHaveFocus();
  expect(input).toHaveValue('package-00');
  expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(section.getByText('Пакет на текущей странице: package-00 · версия 2.0-r2 · apk')).toBeVisible();

  await user.click(input);
  await user.click(section.getByRole('option', { name: 'package-00 · версия 1.0 · apk' }));
  expect(section.getByText('Пакет на текущей странице: package-00 · версия 1.0 · apk')).toBeVisible();
  expect(section.queryByText(/Применённое название пакета:/)).not.toBeInTheDocument();
  expect(sbom).toHaveBeenCalledTimes(1);
});

it('uses only the displayed page for suggestions and still searches the whole report by name', async () => {
  const { user, section, input, sbom } = await mount();
  await user.click(section.getByRole('button', { name: 'Далее · Пакеты · сверху' }));
  await section.findByText('Страница 2');
  expect(sbom.mock.calls[1][1]).toBe(cursor);
  await user.click(input);
  expect(section.getAllByRole('option')).toHaveLength(5);
  expect(section.getByRole('option', { name: /package-29/ })).toBeVisible();

  await user.type(input, 'package-02');
  expect(section.getByText('На текущей странице нет совпадений.')).toBeVisible();
  expect(section.queryByRole('listbox')).not.toBeInTheDocument();
  expect(section.getByText('Страница 2')).toBeVisible();
  expect(sbom).toHaveBeenCalledTimes(2);
  await user.click(section.getByRole('button', { name: 'Найти пакет' }));
  await section.findByText('Совпадений во всём отчёте Пакеты: 1');
  expect(section.getByText('Страница 1')).toBeVisible();
  expect(sbom.mock.calls[2][1]).toBeUndefined();
  expect(sbom.mock.calls[2][3]).toEqual({
    view: 'report-v1',
    limit: 25,
    sort: 'name:asc',
    ecosystem: null,
    name: 'package-02',
  });

  await user.clear(input);
  await user.type(input, 'missing-package{Enter}');
  expect(await section.findByText('Совпадений во всём отчёте Пакеты: 0')).toBeVisible();
  expect(section.getByText('Полный итог Пакеты: 30')).toBeVisible();
  expect(sbom.mock.calls[3][1]).toBeUndefined();
  expect(sbom.mock.calls[3][3]?.name).toBe('missing-package');
});

it('keeps the pager still until click and clears an unsubmitted choice without fetching', async () => {
  const { user, section, input, sbom } = await mount();
  await user.type(input, 'package-29');
  const next = section.getByRole('button', { name: 'Далее · Пакеты · сверху' });
  await user.pointer({ target: next, keys: '[MouseLeft>]' });
  expect(section.getByText('На текущей странице нет совпадений.')).toBeVisible();
  await user.pointer({ target: next, keys: '[/MouseLeft]' });
  await section.findByText('Страница 2');
  expect(input).toHaveValue('package-29');
  await user.click(input);
  await user.click(section.getByRole('option', { name: /package-29/ }));
  await user.click(section.getByRole('button', { name: 'Сбросить название' }));
  expect(input).toHaveValue('');
  expect(section.queryByText(/Пакет на текущей странице:/)).toBeNull();
  expect(section.getByText('Страница 2')).toBeVisible();
  expect(sbom).toHaveBeenCalledTimes(2);
});

it('starts changed suggestions at the first result after selecting the last option', async () => {
  const { user, section, input } = await mount();
  await user.click(input);
  await user.keyboard('{ArrowUp}');
  const list = section.getByRole('listbox');
  list.scrollTop = 300;
  await user.keyboard('p');
  expect(input).not.toHaveAttribute('aria-activedescendant');
  expect(list.scrollTop).toBe(0);
});

it('exposes an active type outside collapsed filters and clears it without changing the name', async () => {
  const { user, section, input, sbom } = await mount();
  await user.type(input, 'package-02{Enter}');
  await section.findByText('Совпадений во всём отчёте Пакеты: 1');
  await chooseScanSelect(section.getByRole('combobox', { name: 'Тип пакетов' }), 'npm', user);
  await section.findByText('По фильтрам пакеты не найдены.');
  const toggle = section.getByText('Фильтры и сортировка · Пакеты');
  await user.click(toggle);
  expect(section.getByText('Тип пакетов: npm')).toBeVisible();
  await user.click(section.getByRole('button', { name: 'Сбросить тип' }));
  expect(toggle).toHaveFocus();
  await section.findByText('Совпадений во всём отчёте Пакеты: 1');
  expect(sbom.mock.calls.at(-1)?.[3]).toMatchObject({ name: 'package-02', ecosystem: null });
});

it('returns from a focused back-retry toast to the pager and leaves subsequent focus alone', async () => {
  const notify = vi.spyOn(toast, 'error');
  const { user, section, sbom } = await mount();
  await user.click(section.getByRole('button', { name: 'Далее · Пакеты · сверху' }));
  await section.findByText('Страница 2');
  sbom.mockRejectedValueOnce(new Error('offline'));
  const previous = section.getByRole('button', { name: 'Назад · Пакеты · сверху' });
  await user.click(previous);
  await waitFor(() => expect(notify).toHaveBeenCalled());
  const action = notify.mock.calls.at(-1)?.[1]?.action;

  if (!action || typeof action !== 'object' || !('onClick' in action)) {
    throw new Error('Missing retry');
  }

  const first = await sbom.mock.results[0].value;
  let release!: () => void;
  sbom.mockReturnValueOnce(
    new Promise((resolve) => {
      release = () => resolve(first);
    }),
  );
  render(
    <div data-sonner-toast="" onBlur={() => previous.focus()}>
      <button data-action="" onClick={action.onClick}>
        Повторить
      </button>
    </div>,
  );
  await user.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(section.getByText('Страница 2').closest('[role="status"]')).toHaveFocus();
  const toggle = section.getByText('Фильтры и сортировка · Пакеты');
  toggle.focus();
  expect(toggle).toHaveFocus();
  release();
  await section.findByText('Страница 1');
  expect(toggle).toHaveFocus();
  expect(section.getByRole('button', { name: 'Далее · Пакеты · сверху' })).toBeEnabled();
});

it('withdraws suggestions when the pager rejects a replacement page', async () => {
  const notify = vi.spyOn(toast, 'error');
  const sbom = fixture();
  const { user, section, input } = await mount(sbom);
  await user.click(input);
  expect(section.getByRole('option', { name: /package-00 · версия 1.0/ })).toBeVisible();
  const firstPage = await sbom.mock.results[0].value;
  sbom.mockResolvedValueOnce(firstPage); // Wrong offset for the requested cursor.
  await user.click(section.getByRole('button', { name: 'Далее · Пакеты · сверху' }));
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith('Пакеты: Не удалось подтвердить страницу отчёта.', {
      closeButton: true,
    }),
  );
  await user.click(input);
  expect(section.getByText('Нет загруженной страницы для подсказок.')).toBeVisible();
  expect(section.queryByRole('listbox')).not.toBeInTheDocument();
});
