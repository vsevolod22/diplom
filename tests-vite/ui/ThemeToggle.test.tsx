import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.removeItem('oci-vision:theme');
  delete document.documentElement.dataset.theme;
});

it('keeps focus, saves the choice and responds to another tab without writing back', async () => {
  const user = userEvent.setup();
  render(<ThemeToggle />);
  const toggle = screen.getByRole('button', { name: 'Включить светлую тему' });
  await user.tab();
  await user.keyboard('{Enter}');
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAccessibleName('Включить тёмную тему');
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(localStorage.getItem('oci-vision:theme')).toBe('light');
  const write = vi.spyOn(Storage.prototype, 'setItem');
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'oci-vision:theme', newValue: 'dark' }));
  });
  expect(toggle).toHaveAccessibleName('Включить светлую тему');
  expect(write).not.toHaveBeenCalled();
});

it('still switches themes if the browser blocks storage', async () => {
  const user = userEvent.setup();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Blocked');
  });
  render(<ThemeToggle />);
  await user.click(screen.getByRole('button'));
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  await user.click(screen.getByRole('button'));
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
});
