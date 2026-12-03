import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ScanPairNote } from '@/features/scans/comparison/presentation';

const pair = { owner: 'alice', aId: 'scan-a', bId: 'scan-b' };
const field = () => screen.getByRole('textbox', { name: 'Что поменяли' });
const save = () => screen.getByRole('button', { name: 'Сохранить заметку' });
const remove = () => screen.getByRole('button', { name: 'Удалить заметку' });
const type = (value: string) => fireEvent.change(field(), { target: { value } });

function persist(value: string) {
  type(value);
  fireEvent.click(save());
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('isolates accounts and ordered pairs on prop changes and restores only saved text on remount', () => {
  const reversed = { ...pair, aId: pair.bId, bId: pair.aId };
  const view = render(<ScanPairNote {...pair} />);
  expect(screen.getByRole('region', { name: 'Что поменяли' })).toBeVisible();
  expect(field()).toHaveAccessibleDescription(expect.stringContaining('вашего аккаунта и пары A → B'));
  expect(field()).toHaveAccessibleDescription(expect.stringContaining('В ссылку и на сервер заметка не попадает'));
  persist('<b>Обновили образ</b>\nhttps://example.test/');
  expect(screen.getByRole('status')).toHaveTextContent('Заметка сохранена в этом браузере.');
  expect(document.querySelector('.scan-pair-note a')).toBeNull();
  expect(screen.queryByText('Обновили образ', { selector: 'b' })).not.toBeInTheDocument();
  type('не сохранять');
  expect(screen.getByRole('status')).toHaveTextContent('Есть несохранённые правки.');

  view.rerender(<ScanPairNote {...reversed} />);
  expect(field()).toHaveValue('');
  persist('обратная пара');
  view.rerender(<ScanPairNote {...pair} owner="bob" />);
  expect(field()).toHaveValue('');
  persist('другой аккаунт');
  view.rerender(<ScanPairNote {...pair} bId="scan-c" />);
  expect(field()).toHaveValue('');
  view.rerender(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('<b>Обновили образ</b>\nhttps://example.test/');
  view.unmount();

  const reloaded = render(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('<b>Обновили образ</b>\nhttps://example.test/');
  fireEvent.click(remove());
  expect(field()).toHaveValue('');
  expect(screen.getByRole('status')).toHaveTextContent('Заметка удалена.');
  reloaded.unmount();

  const next = render(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('');
  next.rerender(<ScanPairNote {...reversed} />);
  expect(field()).toHaveValue('обратная пара');
  next.rerender(<ScanPairNote {...pair} owner="bob" />);
  expect(field()).toHaveValue('другой аккаунт');
});

it('never touches live storage in demo and drops the demo note when the editor leaves that scope', () => {
  const view = render(<ScanPairNote {...pair} />);
  persist('рабочая заметка');
  const storage = vi.spyOn(window, 'localStorage', 'get');
  view.rerender(<ScanPairNote {...pair} demo />);
  expect(field()).toHaveValue('');
  expect(field()).toHaveAccessibleDescription(expect.stringContaining('исчезнет при закрытии пары или перезагрузке'));
  persist('демо заметка');
  expect(screen.getByRole('status')).toHaveTextContent('Заметка сохранена до закрытия этой пары.');
  fireEvent.click(remove());
  persist('ещё одна демо заметка');
  expect(storage).not.toHaveBeenCalled();
  view.rerender(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('рабочая заметка');
  view.rerender(<ScanPairNote {...pair} demo />);
  expect(field()).toHaveValue('');
});

it('reports unavailable storage inline without claiming a write and keeps the draft for retry', () => {
  const storage = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('Disabled', 'SecurityError');
  });
  render(<ScanPairNote {...pair} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось прочитать заметку.');
  persist('черновик');
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось сохранить заметку в браузере.');
  expect(screen.getByRole('status')).not.toHaveTextContent('Заметка сохранена');
  expect(field()).toHaveValue('черновик');
  fireEvent.click(remove());
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось удалить заметку');
  expect(field()).toHaveValue('черновик');
  storage.mockRestore();
  fireEvent.click(save());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Заметка сохранена');
});

it('retains a stored note on failed delete and retains the draft on quota errors', () => {
  const view = render(<ScanPairNote {...pair} />);
  persist('сохранённый текст');
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(() => {
    throw new Error('blocked');
  });
  fireEvent.click(remove());
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось удалить заметку');
  expect(field()).toHaveValue('сохранённый текст');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  persist('новый текст');
  expect(field()).toHaveValue('новый текст');
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось сохранить заметку');
  view.unmount();
  render(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('сохранённый текст');
});

it.each([
  '{',
  JSON.stringify({ version: 2, text: 'неизвестная версия' }),
  JSON.stringify({ version: 1, text: 'а'.repeat(501) }),
  JSON.stringify({ version: 1, text: 'слишком большая запись', extra: 'а'.repeat(4000) }),
])('refuses malformed, unsupported or oversized saved entries', (raw) => {
  const view = render(<ScanPairNote {...pair} />);
  persist('старая запись');
  const key = localStorage.key(0)!;
  expect(key).toMatch(/^diplom:scan-pair-note:v1:/);
  view.unmount();
  localStorage.setItem(key, raw);
  render(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('');
  expect(screen.getByRole('alert')).toHaveTextContent('Формат заметки не распознан');
  fireEvent.click(remove());
  expect(localStorage.getItem(key)).toBeNull();
});

it('bounds entered and stored note text', () => {
  render(<ScanPairNote {...pair} />);
  expect(field()).toHaveAttribute('maxlength', '500');
  expect(save()).toHaveAttribute('aria-disabled', 'true');
  type('а'.repeat(501));
  expect(field()).toHaveValue('');
  persist('а'.repeat(500));
  expect(screen.getByText('500 / 500 знаков')).toBeVisible();
  expect(JSON.parse(localStorage.getItem(localStorage.key(0)!)!)).toEqual({
    version: 1,
    text: 'а'.repeat(500),
  });
});
