import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { NotificationCenter, type ScanNotificationItem } from '@/features/scan-notifications';

const items: readonly ScanNotificationItem[] = [
  {
    id: 'secrets',
    title: 'Найдены возможные секреты',
    target: 'registry.example/alpine:3.20',
    href: '/scans/scan-1?section=secrets#finding-2',
    createdAt: '2026-12-12T09:42:00.000Z',
    read: false,
    tone: 'error',
  },
  {
    id: 'sbom',
    title: 'SBOM готов',
    target: 'registry.example/nginx:1.27',
    href: '/scans/scan-2',
    createdAt: '2026-12-11T18:30:00.000Z',
    read: true,
    tone: 'success',
  },
  {
    id: 'finished',
    title: 'Проверка завершена',
    target: 'registry.example/debian:12',
    href: '/scans/scan-3',
    createdAt: 'not-a-date',
    read: false,
    tone: 'info',
  },
];

const css = readFileSync(
  resolve('src/features/scan-notifications/ui/NotificationCenter/notification-center.css'),
  'utf8',
);

function LocationProbe() {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}${location.hash}`}</output>;
}

function Harness({
  initialItems = items,
  onRead: reportRead,
  onReadAll: reportReadAll,
  onClear: reportClear,
}: {
  initialItems?: readonly ScanNotificationItem[];
  onRead?: (id: string) => void;
  onReadAll?: () => void;
  onClear?: () => void;
}) {
  const [current, setCurrent] = useState(initialItems);

  return (
    <MemoryRouter initialEntries={['/scans/current']}>
      <NotificationCenter
        items={current}
        onRead={(id) => {
          reportRead?.(id);
          setCurrent((rows) => rows.map((row) => (row.id === id ? { ...row, read: true } : row)));
        }}
        onReadAll={() => {
          reportReadAll?.();
          setCurrent((rows) => rows.map((row) => ({ ...row, read: true })));
        }}
        onClear={() => {
          reportClear?.();
          setCurrent([]);
        }}
      />
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('shows a compact bell with an unread indicator and opens an accessible, scrollable list', async () => {
  const user = userEvent.setup();
  render(<Harness />);

  const trigger = screen.getByRole('button', { name: 'Уведомления, непрочитанных: 2' });
  expect(trigger).toHaveClass('scan-notifications__trigger');
  expect(trigger.querySelector('.scan-notifications__indicator')).not.toBeNull();
  expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');

  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Уведомления' });
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(dialog).toHaveAccessibleDescription('Непрочитанных: 2');
  const scroll = within(dialog).getByRole('region', { name: 'Список уведомлений' });
  expect(scroll).toHaveAttribute('tabindex', '0');
  expect(scroll).toHaveClass('scan-notifications__scroll');

  const list = within(dialog).getByRole('list', { name: 'Уведомления' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(3);

  const unread = within(list).getByRole('link', { name: 'Найдены возможные секреты' });
  expect(unread).toHaveAttribute('href', '/scans/scan-1?section=secrets#finding-2');
  expect(unread.closest('li')).toHaveAttribute('data-read', 'false');
  expect(unread.closest('li')).toHaveAttribute('data-tone', 'error');
  expect(unread.closest('li')?.querySelector('time')).toHaveAttribute('dateTime', '2026-12-12T09:42:00.000Z');
  expect(unread.closest('li')?.querySelector('time')?.textContent).not.toBe('');
  expect(within(list).getByText('Ошибка. Не прочитано.')).toBeInTheDocument();
  expect(within(list).getByText('Успех. Прочитано.')).toBeInTheDocument();

  const read = within(list).getByRole('link', { name: 'SBOM готов' });
  const readItem = read.closest('li')!;
  expect(readItem).toHaveAttribute('data-read', 'true');
  expect(within(readItem).getByText('Успех. Прочитано.')).toBeInTheDocument();
  const readState = readItem.querySelector('.scan-notifications__read-state');
  expect(readState).toHaveAttribute('aria-hidden', 'true');
  expect(readState).toHaveAttribute('title', 'Прочитано');
  expect(readState?.textContent).toBe('');
  expect(readState?.querySelector('.scan-notifications__sr-only')).toBeNull();
  expect(within(readItem).queryByRole('button')).not.toBeInTheDocument();
  expect(readState?.querySelector('.lucide-check')).not.toBeNull();
  const unreadItem = unread.closest('li')!;
  expect(unreadItem.textContent?.match(/Не прочитано/g)).toHaveLength(1);
  const readAction = within(unreadItem).getByRole('button', {
    name: 'Отметить «Найдены возможные секреты» прочитанным: registry.example/alpine:3.20',
  });
  expect(readAction).toBeVisible();
  expect(readAction.querySelector('.lucide-mail-open')).not.toBeNull();
  expect(unreadItem.querySelector('.scan-notifications__read-state')).toBeNull();

  const close = within(dialog).getByRole('button', { name: 'Закрыть уведомления' });
  expect(close).toHaveFocus();
  await user.tab({ shift: true });
  expect(within(dialog).getByRole('button', { name: 'Очистить' })).toHaveFocus();
  await user.tab();
  expect(close).toHaveFocus();
});

it('marks one notification read, keeps focus inside the popover and updates the unread count', async () => {
  const onRead = vi.fn();
  const user = userEvent.setup();
  render(<Harness onRead={onRead} />);

  const trigger = screen.getByRole('button', { name: 'Уведомления, непрочитанных: 2' });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Уведомления' });
  const list = within(dialog).getByRole('list', { name: 'Уведомления' });

  await user.click(
    within(list).getByRole('button', {
      name: 'Отметить «Найдены возможные секреты» прочитанным: registry.example/alpine:3.20',
    }),
  );

  expect(onRead).toHaveBeenCalledWith('secrets');
  expect(trigger).toHaveAccessibleName('Уведомления, непрочитанных: 1');
  expect(within(dialog).getByText('Непрочитанных: 1')).toBeInTheDocument();
  const marked = within(list).getByRole('link', { name: 'Найдены возможные секреты' });
  expect(marked.closest('li')).toHaveAttribute('data-read', 'true');
  expect(marked).toHaveFocus();
  expect(
    within(list).queryByRole('button', {
      name: 'Отметить «Найдены возможные секреты» прочитанным: registry.example/alpine:3.20',
    }),
  ).not.toBeInTheDocument();
});

it('reads everything, disables the repeated action and clears to the empty state', async () => {
  const onReadAll = vi.fn();
  const onClear = vi.fn();
  const user = userEvent.setup();
  render(<Harness onReadAll={onReadAll} onClear={onClear} />);

  const trigger = screen.getByRole('button', { name: /^Уведомления/ });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Уведомления' });

  const readAll = within(dialog).getByRole('button', { name: 'Прочитать все' });
  await user.click(readAll);

  expect(onReadAll).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByText('Все прочитаны')).toBeInTheDocument();
  expect(readAll).toHaveAttribute('aria-disabled', 'true');
  expect(readAll).toHaveFocus();
  expect(within(dialog).queryAllByRole('button', { name: /^Отметить «/ })).toHaveLength(0);

  await user.click(within(dialog).getByRole('button', { name: 'Очистить' }));

  expect(onClear).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByText('Пока нет уведомлений')).toBeInTheDocument();
  expect(within(dialog).queryByRole('list')).not.toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Закрыть уведомления' })).toHaveFocus();
  expect(trigger).toHaveAccessibleName('Уведомления');
  expect(trigger.querySelector('.scan-notifications__indicator')).toBeNull();
  expect(within(dialog).queryByRole('button', { name: 'Очистить' })).not.toBeInTheDocument();
});

it('keeps unread items until clearing is confirmed and returns focus on cancellation', async () => {
  const user = userEvent.setup();
  const onClear = vi.fn();
  render(<Harness onClear={onClear} />);
  await user.click(screen.getByRole('button', { name: /^Уведомления/ }));
  const clear = screen.getByRole('button', { name: 'Очистить' });
  await user.click(clear);
  const confirmation = screen.getByRole('alertdialog', { name: 'Очистить уведомления?' });
  await user.click(within(confirmation).getByRole('button', { name: 'Отмена' }));
  expect(onClear).not.toHaveBeenCalled();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(clear).toHaveFocus();
  await user.click(clear);
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Очистить' }));
  expect(onClear).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Пока нет уведомлений')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Закрыть уведомления' })).toHaveFocus();
});

it('closes with Escape, returns focus to the bell and opens with no items', async () => {
  const user = userEvent.setup();
  render(<Harness initialItems={[]} />);

  const trigger = screen.getByRole('button', { name: 'Уведомления' });
  expect(trigger.querySelector('.scan-notifications__indicator')).toBeNull();
  await user.click(trigger);

  const dialog = screen.getByRole('dialog', { name: 'Уведомления' });
  expect(dialog).toHaveAccessibleDescription('Пока нет уведомлений');
  expect(within(dialog).queryByText('Нет уведомлений')).toBeNull();
  expect(within(dialog).getByText('Пока нет уведомлений')).toBeInTheDocument();
  expect(within(dialog).getByText('Здесь появятся результаты проверок.')).toBeInTheDocument();
  expect(within(dialog).queryByRole('list')).not.toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Закрыть уведомления' })).toHaveFocus();

  await user.keyboard('{Escape}');

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('uses an internal report link and marks the opened notification read', async () => {
  const onRead = vi.fn();
  const user = userEvent.setup();
  render(<Harness onRead={onRead} />);

  const trigger = screen.getByRole('button', { name: /^Уведомления/ });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Уведомления' });
  await user.click(within(dialog).getByRole('link', { name: 'Найдены возможные секреты' }));

  expect(onRead).toHaveBeenCalledWith('secrets');
  expect(screen.getByTestId('location')).toHaveTextContent('/scans/scan-1?section=secrets#finding-2');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('keeps the 38px bell, aligned icon column, distinct read styles and 320px-safe width in CSS', () => {
  expect(css).toMatch(
    /\.scan-notifications__trigger\s*\{[^}]*width: 38px;[^}]*height: 38px;[^}]*margin-inline: 2px;/s,
  );
  expect(css).toMatch(/\.scan-notifications__trigger\s*\{[^}]*line-height: 0;/s);
  expect(css).toMatch(/\.scan-notifications__indicator\s*\{[^}]*top: 2px;[^}]*right: 2px;/s);
  expect(css).toMatch(
    /\.scan-notifications__item\s*\{[^}]*grid-template-columns: 28px minmax\(0, 1fr\) 28px;[^}]*gap: 12px;[^}]*padding: 12px;/s,
  );
  expect(css).toMatch(/\.scan-notifications__item\[data-read='false'\]\s*\{[^}]*background: color-mix\(/s);
  expect(css).toMatch(
    /\.scan-notifications__item\[data-read='true'\] \.scan-notifications__link\s*\{[^}]*color: var\(--ui-muted\);[^}]*font-weight: 500;/s,
  );
  expect(css).toMatch(/\.scan-notifications__read\s*\{[^}]*width: 28px;[^}]*height: 28px;/s);
  expect(css).toMatch(/\.scan-notifications__read-state\s*\{[^}]*width: 28px;[^}]*height: 28px;/s);
  expect(css).toContain('width: min(380px, calc(100vw - 16px));');
  expect(css).toMatch(/\.scan-notifications__scroll\s*\{[^}]*scroll-padding-block: 6px;/s);
  expect(css).toContain('white-space: nowrap;');
  expect(css).toMatch(
    /@media \(max-width: 360px\)[\s\S]*\.scan-notifications__item\s*\{[^}]*gap: 10px;[^}]*padding: 10px;/s,
  );
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*animation: none;[\s\S]*\}/);
});
