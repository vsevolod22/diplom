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

const rows = sbomRows.map((row, index) => index === 1
  ? { ...row, name: sbomRows[0].name, version: '2.0-r2' }
  : row);
const cursor = 'opaque:25/+==';

function fixture() {
  const sbom = vi.fn<ScanTransport['sbom']>(async (_, next, _signal, query): Promise<ScanSbom> => {
    const normalized = normalizeReportQuery('sbom', query ?? { view: 'report-v1' });
    const { limit, filters } = normalized;
    const matches = rows.filter(row => (!filters.name || row.name.includes(filters.name)) &&
      (!filters.ecosystem || row.ecosystem === filters.ecosystem));
    const offset = next === cursor ? limit : 0;
    const components = matches.slice(offset, offset + limit);
    return {
      outcome: 'checked', coverage: 'image', image, platform: 'linux/amd64', checkedAt,
      scannerVersion: 'synthetic', os: { name: 'alpine', version: '3.0' },
      componentCount: rows.length, components,
      nextCursor: offset + limit < matches.length ? cursor : null,
      page: { ...normalized, version: 1, offset, returnedCount: components.length,
        totalCount: rows.length, matchedCount: matches.length },
    };
  });
  return sbom;
}

async function mount(sbom = fixture()) {
  const user = userEvent.setup();
  const transport: ScanTransport = { ...unavailableScanTransport, kind: 'live', sbom };
  render(<ScanReportSections status={{ ...status, checks: ['sbom'] }} transport={transport}
    scope={['sbom-combobox-fixture']} demo={false} filter="all" onResetFilter={() => {}} />);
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
  expect(sbom.mock.calls[2][3]).toEqual({ view: 'report-v1', limit: 25, sort: 'name:asc', ecosystem: null, name: 'package-02' });

  await user.clear(input);
  await user.type(input, 'missing-package{Enter}');
  expect(await section.findByText('Совпадений во всём отчёте Пакеты: 0')).toBeVisible();
  expect(section.getByText('Полный итог Пакеты: 30')).toBeVisible();
  expect(sbom.mock.calls[3][1]).toBeUndefined();
  expect(sbom.mock.calls[3][3]?.name).toBe('missing-package');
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
  await waitFor(() => expect(notify).toHaveBeenCalledWith(
    'Пакеты: Не удалось подтвердить страницу отчёта.', { closeButton: true },
  ));
  await user.click(input);
  expect(section.getByText('Нет загруженной страницы для подсказок.')).toBeVisible();
  expect(section.queryByRole('listbox')).not.toBeInTheDocument();
});
