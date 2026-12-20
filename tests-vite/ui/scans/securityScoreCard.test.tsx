import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { SecurityScore } from '@/features/security-score';
import { asOf, completeSecurityScan, publicationDeadline } from './securityScoreFixture';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('provides an accessible score and disclosure without presenting signals as confirmed secrets', async () => {
  const user = userEvent.setup();
  render(<SecurityScore status={completeSecurityScan({ possibleSecrets: 1, vulnerabilities: 1 })} />);
  const card = screen.getByRole('region', { name: 'Индекс безопасности образа' });
  const meter = within(card).getByRole('meter', { name: 'Индекс безопасности образа' });
  expect(meter).toHaveAttribute('aria-valuetext', '39 из 100');
  expect(within(card).getByText('Методика v1.0')).toBeVisible();
  expect(within(card).getByText(/Уровни уязвимостей неизвестны/)).toBeVisible();

  const disclosure = within(card).getByText('Как рассчитан индекс');
  expect(disclosure.closest('details')).not.toHaveAttribute('open');
  await user.click(disclosure);
  expect(disclosure.closest('details')).toHaveAttribute('open');
  expect(screen.queryByText(/Сигналы секретов требуют ручной проверки/)).toBeNull();
  expect(within(card).getByText(/Сигналов: 1 · вычет 8/)).toBeVisible();
  expect(within(card).getByRole('list', { name: 'Ограничения индекса' })).toBeVisible();
  const method = within(card).getByRole('button', { name: 'Вычеты и ограничения' });
  await user.click(method);
  const dialog = screen.getByRole('dialog', { name: /Методика расчёта индекса/ });
  expect(within(dialog).getByText(/Сигналы секретов требуют ручной проверки/)).toBeVisible();
  await user.keyboard('{Escape}');
  expect(method).toHaveFocus();
});

it('shows no numeric meter for a running or failed scan and updates when a result arrives', () => {
  vi.useFakeTimers();
  vi.setSystemTime(asOf);
  const status = completeSecurityScan();
  const { rerender } = render(<SecurityScore status={{ ...status, state: 'running' }} />);
  expect(screen.queryByRole('meter')).not.toBeInTheDocument();
  expect(screen.getByText('Результаты ещё не опубликованы.')).toBeVisible();
  rerender(<SecurityScore status={{ ...status, state: 'failed' }} />);
  expect(screen.queryByRole('meter')).not.toBeInTheDocument();
  expect(screen.getByText('Сканирование завершилось с ошибкой. Индекс не рассчитан.')).toBeVisible();
  rerender(<SecurityScore status={status} />);
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100');
});

it('automatically removes a perfect score when the database publication deadline passes', () => {
  vi.useFakeTimers();
  vi.setSystemTime(publicationDeadline - 1);
  render(<SecurityScore status={completeSecurityScan()} />);
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100');
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '59');
  expect(screen.getByRole('meter')).toHaveAccessibleDescription(/База уязвимостей устарела/);
});

it('shows coverage gaps and known causes beside the unchanged partial score', () => {
  vi.useFakeTimers();
  vi.setSystemTime(asOf);
  const status = completeSecurityScan({ root: true });
  render(
    <SecurityScore
      status={{
        ...status,
        state: 'partial',
        perCheck: {
          ...status.perCheck,
          vuln: { check: 'vuln', coverage: 'image', outcome: 'unsupported', reason: 'OS_UNKNOWN' },
          sbom: { check: 'sbom', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED' },
        },
      }}
    />,
  );
  const meter = screen.getByRole('meter');
  expect(meter).toHaveAttribute('aria-valuenow', '33');
  expect(meter).toHaveAttribute('aria-valuetext', '33 из 100; охват неполный');
  expect(meter).toHaveAttribute('data-partial', 'true');
  expect(within(meter).queryByText(/из 4/)).not.toBeInTheDocument();
  expect(screen.getByText('Неполный охват')).toBeVisible();
  expect(screen.getByText('Индекс с ограничениями')).toBeVisible();
  const breakdown = screen.getByLabelText('Расчёт по выполненным проверкам');
  expect(within(breakdown).getByText('2 из 4')).toBeVisible();
  expect(within(breakdown).getByText('33 из 45')).toBeVisible();
  expect(
    screen.getByRole('region', { name: 'Индекс безопасности образа' }).textContent?.match(/2 из 4/g),
  ).toHaveLength(1);
  expect(meter).toHaveAccessibleDescription(/Проверок учтено\s+2 из 4/);
  expect(meter).toHaveAccessibleDescription(/В расчёте только проверки с результатом/);
  expect(meter).toHaveAccessibleDescription(/не поддерживается \(операционная система не определена\)/);
  expect(meter).toHaveAccessibleDescription(/SBOM\): не удалось проверить/);
  expect(meter).toHaveAccessibleDescription(/0 баллов: риск неизвестен/);
  expect(
    within(screen.getByRole('list', { name: 'Что ограничивает индекс' })).getAllByRole('listitem'),
  ).toHaveLength(2);
});

it('does not present a completed secrets-only scan as full coverage', () => {
  vi.useFakeTimers();
  vi.setSystemTime(asOf);
  const status = completeSecurityScan();
  render(<SecurityScore status={{ ...status, checks: ['secret'] }} />);
  const meter = screen.getByRole('meter');
  expect(meter).toHaveAttribute('aria-valuenow', '25');
  const breakdown = screen.getByLabelText('Расчёт по выполненным проверкам');
  expect(within(breakdown).getByText('1 из 4')).toBeVisible();
  expect(within(breakdown).getByText('25 из 25')).toBeVisible();
  expect(meter).toHaveAccessibleDescription(/Уязвимости пакетов: не запрашивалось/);
  expect(meter).toHaveAccessibleDescription(/Проверок учтено\s+1 из 4/);
});
