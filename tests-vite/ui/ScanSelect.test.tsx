import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { SbomReportControls } from '@/features/scans/report/controls';
import { chooseScanSelect } from './scans/scanSelectTestUtils';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const options = [
  { value: '', label: 'Все типы' },
  { value: 'apk', label: 'Alpine' },
  { value: 'disabled', label: 'Недоступный', disabled: true },
  { value: 'deb', label: 'Debian' },
];
function Example() {
  const [value, setValue] = useState('');

  return (
    <>
      <label htmlFor="types">Тип пакетов</label>
      <ScanSelect id="types" value={value} onValueChange={setValue} options={options} />
      <button>Дальше</button>
    </>
  );
}

it('opens themed DOM options in a portal, marks the selection and preserves empty/all values', async () => {
  const user = userEvent.setup();
  const { container } = render(<Example />);
  const trigger = screen.getByRole('combobox', { name: 'Тип пакетов' });
  expect(trigger.tagName).toBe('BUTTON');
  expect(trigger).toHaveTextContent('Все типы');
  await user.click(trigger);
  const menu = screen.getByRole('listbox');
  expect(container).not.toContainElement(menu);
  expect(menu).toHaveClass('scan-select__content');
  expect(menu.querySelector('.scan-select__viewport')).toBeInTheDocument();
  expect(within(menu).getByRole('option', { name: 'Все типы' })).toHaveAttribute('aria-selected', 'true');
  expect(
    within(menu).getByRole('option', { name: 'Все типы' }).querySelector('.scan-select__check'),
  ).toBeInTheDocument();
  await user.click(within(menu).getByRole('option', { name: 'Alpine' }));
  expect(trigger).toHaveTextContent('Alpine');
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('listbox')).toBeNull();
  await chooseScanSelect(trigger, 'Все типы', user);
  expect(trigger).toHaveTextContent('Все типы');
});

it('supports keyboard opening, arrows, Home/End, typeahead, Escape and Tab without mount autofocus', async () => {
  const user = userEvent.setup();
  render(<Example />);
  expect(document.body).toHaveFocus();
  await user.tab();
  const trigger = screen.getByRole('combobox');
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}{End}{Enter}');
  expect(trigger).toHaveTextContent('Debian');
  expect(trigger).toHaveFocus();
  await user.keyboard(' {Home}{ArrowDown}{ArrowDown}{Enter}');
  expect(trigger).toHaveTextContent('Debian');
  await user.keyboard('{Enter}{Home}a');
  expect(screen.getByRole('option', { name: 'Alpine' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(trigger).toHaveTextContent('Debian');
  expect(trigger).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Дальше' })).toHaveFocus();
});

it('honors disabled triggers, disabled options and an ancestor disabled while the portal is open', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const view = render(
    <fieldset>
      <ScanSelect aria-label="Тип" value="" options={options} onValueChange={change} />
    </fieldset>,
  );
  await user.click(screen.getByRole('combobox'));
  expect(screen.getByRole('option', { name: 'Недоступный' })).toHaveAttribute('aria-disabled', 'true');
  await user.click(screen.getByRole('option', { name: 'Недоступный' }));
  expect(change).not.toHaveBeenCalled();
  view.rerender(
    <fieldset disabled>
      <ScanSelect aria-label="Тип" value="" options={options} onValueChange={change} />
    </fieldset>,
  );
  fireEvent.click(screen.getByRole('option', { name: 'Alpine' }));
  expect(change).not.toHaveBeenCalled();
  view.rerender(<ScanSelect aria-label="Тип" value="" disabled options={options} onValueChange={change} />);
  await user.click(screen.getByRole('combobox'));
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(screen.getByRole('combobox')).toBeDisabled();
});

it('commits natural keyboard selection before a newer SBOM query replaces the owner callback', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const initial = { view: 'report-v1', limit: 25, sort: 'name:asc', ecosystem: null, name: null } as const;
  const newer = { ...initial, sort: 'ecosystem:asc', name: 'fresh-package' } as const;
  const view = render(<SbomReportControls query={initial} disabled={false} onChange={change} />);
  await user.click(screen.getByText('Фильтры и сортировка · Пакеты'));
  const trigger = screen.getByRole('combobox', { name: 'Сортировка · Пакеты' });
  trigger.focus();
  await user.keyboard('{Enter}{End}{ArrowUp}{ArrowUp}');
  const option = screen.getByRole('option', { name: 'Имя: Я → А' });
  expect(option).toHaveFocus();
  // Hold the real library cleanup, not an invoked/mock onCloseAutoFocus prop.
  vi.useFakeTimers();
  fireEvent.keyDown(option, { key: 'Enter' });
  const beforeCleanup = change.mock.calls.slice();
  expect(screen.queryByRole('listbox')).toBeNull();
  view.rerender(<SbomReportControls query={newer} disabled={false} onChange={change} />);
  await act(async () => {
    await vi.runAllTimersAsync();
  });
  expect(beforeCleanup).toEqual([[{ ...initial, sort: 'name:desc' }]]);
  expect(change.mock.calls).toEqual(beforeCleanup);
  expect(trigger).toHaveTextContent('Экосистема: А → Я');
  expect(screen.getByText('Применённое название пакета: fresh-package')).toBeVisible();
});

it('commits closed-trigger typeahead immediately without opening a menu or retaining a selection', async () => {
  const user = userEvent.setup();
  render(<Example />);
  await user.tab();
  const trigger = screen.getByRole('combobox');
  await user.keyboard('d');
  expect(trigger).toHaveTextContent('Debian');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}{Escape}');
  expect(trigger).toHaveTextContent('Debian');
  expect(trigger).toHaveFocus();
});

it('never applies latent closed typeahead over an explicit choice of the current option', async () => {
  const user = userEvent.setup();
  render(<Example />);
  await user.tab();
  await user.keyboard('d{Enter}{Home}');
  const all = screen.getByRole('option', { name: 'Все типы' });
  expect(all).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('combobox')).toHaveTextContent('Все типы');
  expect(screen.queryByRole('listbox')).toBeNull();
});

it.each(['query', 'owner'] as const)(
  'invalidates the selection when trigger focus replaces the %s epoch',
  async (replacement) => {
    const user = userEvent.setup();
    const change = vi.fn();
    let replaceOnFocus = false;
    function Owner() {
      const [revision, setRevision] = useState(0);

      return (
        <ScanSelect
          aria-label="Тип"
          value={revision && replacement === 'query' ? 'apk' : ''}
          options={options}
          onFocus={() => {
            if (!replaceOnFocus) {
              return;
            }

            replaceOnFocus = false;
            flushSync(() => setRevision(1));
          }}
          onValueChange={(next) => change({ revision, next })}
        />
      );
    }

    render(<Owner />);
    await user.tab();
    await user.keyboard('{Enter}{End}');
    expect(screen.getByRole('option', { name: 'Debian' })).toHaveFocus();
    replaceOnFocus = true;
    await user.keyboard('{Enter}');
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox')).toHaveTextContent(replacement === 'query' ? 'Alpine' : 'Все типы');
    expect(screen.getByRole('combobox')).toHaveFocus();
    expect(screen.queryByRole('listbox')).toBeNull();
  },
);

it('cannot return stale cleanup focus after the user moves to another control', async () => {
  const user = userEvent.setup();
  render(<Example />);
  await user.tab();
  await user.keyboard('{Enter}{End}');
  const option = screen.getByRole('option', { name: 'Debian' });
  expect(option).toHaveFocus();
  vi.useFakeTimers();
  fireEvent.keyDown(option, { key: 'Enter' });
  screen.getByRole('button', { name: 'Дальше' }).focus();
  await act(async () => {
    await vi.runAllTimersAsync();
  });
  expect(screen.getByRole('button', { name: 'Дальше' })).toHaveFocus();
  expect(screen.getByRole('combobox')).toHaveTextContent('Debian');
});

it('does not submit a surrounding form when choosing an option', async () => {
  const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
  render(
    <form onSubmit={submit}>
      <Example />
    </form>,
  );
  await chooseScanSelect(screen.getByRole('combobox'), 'Debian');
  expect(submit).not.toHaveBeenCalled();
});
