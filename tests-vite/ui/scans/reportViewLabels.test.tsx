import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  SecretReportControls,
  SbomReportControls,
  VulnReportControls,
} from '@/features/scans/report/controls';
import { chooseScanSelect } from './scanSelectTestUtils';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Network forbidden');
    }),
  );
  for (const name of ['XMLHttpRequest', 'WebSocket', 'EventSource']) {
    vi.stubGlobal(
      name,
      class {
        constructor() {
          throw new Error('Network forbidden');
        }
      },
    );
  }
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows the fixed CVE7 page size on the report while retaining sort and severity payloads', async () => {
  const onChange = vi.fn();
  render(
    <VulnReportControls
      label="Уязвимости"
      query={{ view: 'report-v1', limit: 7 }}
      disabled={false}
      onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByText('Фильтры и сортировка · Уязвимости'));
  expect(screen.getByText('По 7 находок на странице')).toBeVisible();
  expect(screen.queryByLabelText('Строк на странице · Уязвимости')).toBeNull();
  await chooseScanSelect(screen.getByLabelText('Сортировка · Уязвимости'), 'Сначала низкие');
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', limit: 7, sort: 'severity:asc' });
  fireEvent.click(screen.getByRole('button', { name: 'Высокие и критические' }));
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', limit: 7, severity: ['HIGH', 'CRITICAL'] });
});

const cases = [
  {
    label: 'CVE',
    Component: VulnReportControls,
    sorts: [
      ['severity:desc', 'Сначала критические'],
      ['severity:asc', 'Сначала низкие'],
    ],
  },
  {
    label: 'Пакеты',
    Component: SbomReportControls,
    sorts: [
      ['name:asc', 'Имя: А → Я'],
      ['name:desc', 'Имя: Я → А'],
      ['ecosystem:asc', 'Экосистема: А → Я'],
      ['ecosystem:desc', 'Экосистема: Я → А'],
    ],
  },
  {
    label: 'Возможные секреты',
    Component: SecretReportControls,
    sorts: [
      ['ruleId:asc', 'Правило: А → Я'],
      ['ruleId:desc', 'Правило: Я → А'],
      ['line:asc', 'Строка: по возрастанию'],
      ['line:desc', 'Строка: по убыванию'],
    ],
  },
] as const;

for (const { label, Component, sorts } of cases) {
  it(`${label}: renders every Russian sort option and preserves its query value`, async () => {
    const onChange = vi.fn();
    // Each callback echoes the controlled value, as the report owner does.
    const { rerender } = render(
      <Component query={{ view: 'report-v1' }} disabled={false} onChange={onChange} />,
    );
    fireEvent.click(screen.getByText(`Фильтры и сортировка · ${label}`));
    const sort = screen.getByLabelText(`Сортировка · ${label}`);
    for (const [index, [value, text]] of sorts.entries()) {
      const previous = sorts[(index + 1) % sorts.length][0];
      rerender(
        <Component
          query={{ view: 'report-v1', sort: previous } as never}
          disabled={false}
          onChange={onChange}
        />,
      );
      await chooseScanSelect(sort, text);
      expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', sort: value });
    }
  });

  it(`${label}: offers all report page sizes with numeric payloads`, async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Component query={{ view: 'report-v1' }} disabled={false} onChange={onChange} />,
    );
    fireEvent.click(screen.getByText(`Фильтры и сортировка · ${label}`));
    for (const value of [5, 7, 10, 25, 50] as const) {
      rerender(
        <Component
          query={{ view: 'report-v1', limit: value === 5 ? 25 : 5 }}
          disabled={false}
          onChange={onChange}
        />,
      );
      await chooseScanSelect(screen.getByLabelText(`Строк на странице · ${label}`), String(value));
      expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', limit: value });
    }
  });
}

it('drops an erased rule when filtering secrets by line number', async () => {
  const onChange = vi.fn();
  render(
    <SecretReportControls
      query={{ view: 'report-v1', ruleId: 'rule-1111111111111111' }}
      disabled={false}
      onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByText('Фильтры и сортировка · Возможные секреты'));
  await userEvent.clear(screen.getByRole('textbox', { name: 'Код правила' }));
  await chooseScanSelect(screen.getByRole('combobox', { name: /Номер строки/ }), 'Известен');
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', ruleId: null, linePresence: 'known' });
});

it('retains severity values, all/null reset, quick filters and the unknown-severity ordering hint', async () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <VulnReportControls query={{ view: 'report-v1' }} disabled={false} onChange={onChange} />,
  );
  fireEvent.click(screen.getByText('Фильтры и сортировка · CVE'));
  const severities = [
    ['', 'Все уровни опасности'],
    ['HIGH,CRITICAL', 'Высокие и критические'],
    ['UNKNOWN', 'Не определён'],
    ['LOW', 'Низкий'],
    ['MEDIUM', 'Средний'],
    ['HIGH', 'Высокий'],
    ['CRITICAL', 'Критический'],
  ];
  for (const [value, text] of severities) {
    rerender(
      <VulnReportControls
        query={{ view: 'report-v1', severity: value === 'LOW' ? ['HIGH'] : ['LOW'] }}
        disabled={false}
        onChange={onChange}
      />,
    );
    await chooseScanSelect(screen.getByLabelText('Уровень опасности · CVE'), text);
    expect(onChange).toHaveBeenLastCalledWith({
      view: 'report-v1',
      severity: value ? value.split(',') : null,
    });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Высокие и критические' }));
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', severity: ['HIGH', 'CRITICAL'] });
  expect(screen.getByText(/Находки с неизвестным уровнем опасности — в конце списка/)).toBeVisible();
  expect(screen.queryByText(/\/page/)).not.toBeInTheDocument();
});

it('keeps invalid SBOM drafts local and does not apply them when the ecosystem changes', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<SbomReportControls query={{ view: 'report-v1' }} disabled={false} onChange={onChange} />);
  await user.click(screen.getByText('Фильтры и сортировка · Пакеты'));
  const input = screen.getByRole('combobox', { name: 'Название пакета' });
  await user.type(input, 'invalid package');
  await user.click(screen.getByRole('button', { name: 'Найти пакет' }));
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('alert')).toBeVisible();
  expect(onChange).not.toHaveBeenCalled();
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Тип пакетов' }), 'npm', user);
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', ecosystem: 'npm' });
  expect(input).toHaveValue('invalid package');
  await user.clear(input);
  await user.type(input, '@scope/package');
  await user.click(screen.getByRole('button', { name: 'Найти пакет' }));
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', name: '@scope/package' });
  expect(input).toHaveAttribute('aria-invalid', 'false');
});

it('preserves an unapplied Secrets rule draft across dropdown changes and validates only on submit', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const { rerender } = render(
    <SecretReportControls query={{ view: 'report-v1' }} disabled={false} onChange={onChange} />,
  );
  await user.click(screen.getByText('Фильтры и сортировка · Возможные секреты'));
  const input = screen.getByRole('textbox', { name: 'Код правила' });
  await user.type(input, 'invalid rule');
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Номер строки' }), 'Известен', user);
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', linePresence: 'known' });
  rerender(
    <SecretReportControls
      query={{ view: 'report-v1', linePresence: 'known' }}
      disabled={false}
      onChange={onChange}
    />,
  );
  expect(screen.getByRole('textbox', { name: 'Код правила' })).toBe(input);
  expect(input).toHaveValue('invalid rule');
  onChange.mockClear();
  await user.click(screen.getByRole('button', { name: 'Найти по правилу' }));
  expect(onChange).not.toHaveBeenCalled();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  await user.clear(input);
  await user.type(input, 'RULE_1');
  await user.click(screen.getByRole('button', { name: 'Найти по правилу' }));
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', linePresence: 'known', ruleId: 'RULE_1' });
});

it('keeps line-presence options accessible and resets their value to null', async () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <SecretReportControls
      query={{ view: 'report-v1', linePresence: 'known' }}
      disabled={false}
      onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByText('Фильтры и сортировка · Возможные секреты'));
  await chooseScanSelect(screen.getByLabelText('Номер строки'), 'Неизвестен');
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', linePresence: 'unknown' });
  rerender(
    <SecretReportControls
      query={{ view: 'report-v1', linePresence: 'unknown' }}
      disabled={false}
      onChange={onChange}
    />,
  );
  await chooseScanSelect(screen.getByLabelText('Номер строки'), 'Все строки');
  expect(onChange).toHaveBeenLastCalledWith({ view: 'report-v1', linePresence: null });
  expect(
    within(screen.getByRole('group', { name: /Весь отчёт/ })).getByLabelText('Код правила'),
  ).toBeVisible();
});
