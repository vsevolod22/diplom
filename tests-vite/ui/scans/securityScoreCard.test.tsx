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
  expect(within(card).getByText(/Сигналы секретов требуют ручной проверки/)).toBeVisible();
  expect(within(card).getByText(/Сигналов: 1 · вычет 8/)).toBeVisible();
  expect(within(card).getByRole('list', { name: 'Ограничения индекса' })).toBeVisible();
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
});
