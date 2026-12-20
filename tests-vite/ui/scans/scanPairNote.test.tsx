import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanPairNote } from '@/features/scans/comparison/presentation';

const pair = { owner: 'alice', aId: 'scan-a', bId: 'scan-b' };
const field = () => screen.getByRole('textbox', { name: 'Заметка к паре' });
const save = () => screen.getByRole('button', { name: 'Сохранить заметку' });
const remove = () => screen.getByRole('button', { name: 'Удалить заметку' });
function confirmDelete() {
  fireEvent.click(remove());
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Удалить заметку' }));
}

const type = (value: string) => fireEvent.change(field(), { target: { value } });

function persist(value: string) {
  type(value);
  fireEvent.click(save());
}

const storedRaw = (text: string) => JSON.stringify({ version: 1, text });
const announceStorage = (key: string, newValue: string | null) => {
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: window.localStorage }));
  });
};

beforeEach(() => {
  vi.spyOn(toast, 'success');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('isolates accounts and ordered pairs on prop changes and restores only saved text on remount', () => {
  const reversed = { ...pair, aId: pair.bId, bId: pair.aId };
  const view = render(<ScanPairNote {...pair} />);
  expect(screen.getByRole('region', { name: 'Заметка к паре' })).toBeVisible();
  expect(field()).toHaveAccessibleDescription(expect.stringContaining('вашего аккаунта и пары A → B'));
  expect(field()).toHaveAccessibleDescription(expect.stringContaining('Только в этом браузере'));
  expect(field()).toHaveAccessibleDescription(expect.stringContaining('Не записывайте секреты.'));
  persist('<b>Обновили образ</b>\nhttps://example.test/');
  expect(toast.success).toHaveBeenCalledWith('Заметка сохранена', expect.any(Object));
  expect(document.querySelector('.scan-pair-note a')).toBeNull();
  expect(screen.queryByText('Обновили образ', { selector: 'b' })).not.toBeInTheDocument();
  type('не сохранять');
  expect(screen.getByRole('status')).toHaveTextContent('Черновик');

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
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(field()).toHaveValue('<b>Обновили образ</b>\nhttps://example.test/');
  confirmDelete();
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
  const scope = screen.getByText('До выхода из сравнения, смены пары или перезагрузки.');
  expect(scope).not.toBeVisible();
  fireEvent.click(screen.getByText('Хранение заметки'));
  expect(scope).toBeVisible();
  expect(field()).toHaveAccessibleDescription(expect.stringContaining(scope.textContent!));
  persist('демо заметка');
  expect(toast.success).toHaveBeenCalledWith('Заметка сохранена', expect.any(Object));
  confirmDelete();
  persist('ещё одна демо заметка');
  expect(storage).not.toHaveBeenCalled();
  view.rerender(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('рабочая заметка');
  view.rerender(<ScanPairNote {...pair} demo />);
  expect(field()).toHaveValue('');
});

it('toasts failed writes without claiming success and keeps the draft for the existing save action', () => {
  const showError = vi.spyOn(toast, 'error');
  const storage = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('Disabled', 'SecurityError');
  });
  render(<ScanPairNote {...pair} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось прочитать заметку.');
  persist('черновик');
  expect(showError).toHaveBeenLastCalledWith('Не удалось сохранить заметку.', { id: 'scan-pair-note-save' });
  expect(screen.queryByText('Не удалось сохранить заметку.')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).not.toHaveTextContent('Заметка сохранена');
  expect(field()).toHaveValue('черновик');
  confirmDelete();
  expect(showError).toHaveBeenLastCalledWith('Не удалось удалить заметку.', { id: 'scan-pair-note-delete' });
  expect(field()).toHaveValue('черновик');
  storage.mockRestore();
  fireEvent.click(save());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(toast.success).toHaveBeenCalledWith('Заметка сохранена', expect.any(Object));
});

it('retains a stored note on failed delete and retains the draft on quota errors', () => {
  const showError = vi.spyOn(toast, 'error');
  const view = render(<ScanPairNote {...pair} />);
  persist('сохранённый текст');
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(() => {
    throw new Error('blocked');
  });
  confirmDelete();
  expect(showError).toHaveBeenLastCalledWith('Не удалось удалить заметку.', { id: 'scan-pair-note-delete' });
  expect(field()).toHaveValue('сохранённый текст');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  persist('новый текст');
  expect(field()).toHaveValue('новый текст');
  expect(showError).toHaveBeenLastCalledWith('Не удалось сохранить заметку.', { id: 'scan-pair-note-save' });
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
  confirmDelete();
  expect(localStorage.getItem(key)).toBeNull();
});

it('counts 500 visible symbols and keeps a pasted 490-symbol note after reload', () => {
  const view = render(<ScanPairNote {...pair} />);
  expect(field()).not.toHaveAttribute('maxlength');
  expect(save()).toHaveAttribute('aria-disabled', 'true');
  const longNote =
    '📦 Обновили пакет. '.repeat(24) + 'Решение: не выпускать до повторной проверки. Ошибка: № 42.';
  expect(longNote.length).toBeGreaterThan(500);
  type(longNote);
  expect(field()).toHaveValue(longNote);
  expect(screen.getByText('490 / 500 знаков')).toBeVisible();
  fireEvent.click(save());
  expect(toast.success).toHaveBeenCalledWith('Заметка сохранена', expect.any(Object));
  expect(JSON.parse(localStorage.getItem(localStorage.key(0)!)!)).toEqual({ version: 1, text: longNote });
  view.unmount();
  render(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue(longNote);
});

it('counts grapheme clusters instead of UTF-16 code units', () => {
  const family = '👨‍👩‍👧‍👦'.repeat(500);
  const view = render(<ScanPairNote {...pair} />);
  type(family);
  expect(screen.getByText('500 / 500 знаков')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(save());
  expect(toast.success).toHaveBeenCalledWith('Заметка сохранена', expect.any(Object));
  view.unmount();
  render(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue(family);
});

it('does not silently truncate text over the limit and explains how to fix it', () => {
  render(<ScanPairNote {...pair} />);
  const tooLong = 'а'.repeat(501);
  type(tooLong);
  expect(field()).toHaveValue(tooLong);
  expect(screen.getByRole('alert')).toHaveTextContent('Уберите ещё 1 знак.');
  type('а'.repeat(522));
  expect(screen.getByRole('alert')).toHaveTextContent('Уберите ещё 22 знака.');
  expect(screen.queryByText(/500 знаков/)).not.toBeInTheDocument();
  expect(save()).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(save());
  expect(localStorage.length).toBe(0);
  type('а'.repeat(500));
  expect(screen.getByText('500 / 500 знаков')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(save());
  expect(JSON.parse(localStorage.getItem(localStorage.key(0)!)!)).toEqual({
    version: 1,
    text: 'а'.repeat(500),
  });
});

it('updates a clean note from another tab and saves the merged text', () => {
  const first = render(<ScanPairNote {...pair} />);
  const firstField = within(first.container).getByRole('textbox', { name: 'Заметка к паре' });
  fireEvent.change(firstField, { target: { value: 'Решение: сверить zlib.' } });
  fireEvent.click(within(first.container).getByRole('button', { name: 'Сохранить заметку' }));
  const key = localStorage.key(0)!;

  const second = render(<ScanPairNote {...pair} />);
  const secondField = within(second.container).getByRole('textbox', { name: 'Заметка к паре' });
  fireEvent.change(secondField, { target: { value: 'Выпуск остановлен. Нужна проверка zlib.' } });
  fireEvent.click(within(second.container).getByRole('button', { name: 'Сохранить заметку' }));
  announceStorage(key, localStorage.getItem(key));

  expect(firstField).toHaveValue('Выпуск остановлен. Нужна проверка zlib.');
  expect(within(first.container).getByRole('status')).toHaveTextContent(
    'Заметка обновлена в другой вкладке.',
  );
  fireEvent.change(firstField, { target: { value: 'Выпуск остановлен. Нужна проверка zlib. 16.12.' } });
  fireEvent.click(within(first.container).getByRole('button', { name: 'Сохранить заметку' }));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
    version: 1,
    text: 'Выпуск остановлен. Нужна проверка zlib. 16.12.',
  });
  second.unmount();
  first.unmount();
  render(<ScanPairNote {...pair} />);
  expect(field()).toHaveValue('Выпуск остановлен. Нужна проверка zlib. 16.12.');
});

it('keeps a dirty draft on remote change, blocks silent overwrite and offers a clear exit', () => {
  render(<ScanPairNote {...pair} />);
  persist('Исходный текст.');
  const key = localStorage.key(0)!;
  type('Мой черновик.');
  const remoteRaw = storedRaw('Чужое изменение.');
  act(() => {
    localStorage.setItem(key, remoteRaw);
  });
  announceStorage(key, remoteRaw);

  expect(field()).toHaveValue('Мой черновик.');
  expect(screen.getByRole('alert')).toHaveTextContent('Заметка изменена в другой вкладке');
  expect(screen.getByText('Из другой вкладки')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Сохранить заметку' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Удалить заметку' })).toBeNull();
  expect(localStorage.getItem(key)).toBe(remoteRaw);
  expect(field()).toHaveValue('Мой черновик.');
  expect(screen.getByText('Чужое изменение.')).toBeVisible();
  const pointer = { detail: 1, clientX: 359, clientY: 693 };
  fireEvent.click(screen.getByRole('button', { name: 'Взять из другой вкладки' }), pointer);
  fireEvent.click(remove(), { ...pointer, detail: 2 });
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(field()).toHaveValue('Чужое изменение.');
  expect(localStorage.getItem(key)).toBe(remoteRaw);
  expect(screen.queryByText(/Заметка изменена в другой вкладке/)).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Загружена версия из другой вкладки.');
});

it('rechecks freshness on save and delete even without a storage event and resolves explicitly', () => {
  render(<ScanPairNote {...pair} />);
  persist('Сохранённый текст.');
  const key = localStorage.key(0)!;
  type('Мой свежий черновик.');
  const remoteRaw = storedRaw('Чужое изменение без события.');
  localStorage.setItem(key, remoteRaw);

  fireEvent.click(save());
  expect(field()).toHaveValue('Мой свежий черновик.');
  expect(localStorage.getItem(key)).toBe(remoteRaw);
  expect(screen.getByRole('alert')).toHaveTextContent('Заметка изменена в другой вкладке');
  const thirdVersion = storedRaw('Ещё одно изменение до выбора версии.');
  localStorage.setItem(key, thirdVersion);
  fireEvent.click(screen.getByRole('button', { name: 'Оставить мою' }));
  expect(localStorage.getItem(key)).toBe(thirdVersion);
  expect(screen.getByText(/Ещё одно изменение до выбора версии/)).toBeVisible();
  expect(field()).toHaveValue('Мой свежий черновик.');
  fireEvent.click(screen.getByRole('button', { name: 'Оставить мою' }));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ version: 1, text: 'Мой свежий черновик.' });
  expect(toast.success).toHaveBeenCalledWith('Заметка сохранена', expect.any(Object));
  expect(screen.queryByText(/Заметка изменена в другой вкладке/)).not.toBeInTheDocument();

  const newerRaw = storedRaw('Чужое изменение перед удалением.');
  localStorage.setItem(key, newerRaw);
  confirmDelete();
  expect(localStorage.getItem(key)).toBe(newerRaw);
  expect(field()).toHaveValue('Мой свежий черновик.');
  expect(screen.getByRole('alert')).toHaveTextContent('Заметка изменена в другой вкладке');
  fireEvent.click(screen.getByRole('button', { name: 'Взять из другой вкладки' }));
  expect(field()).toHaveValue('Чужое изменение перед удалением.');
  expect(localStorage.getItem(key)).toBe(newerRaw);
  confirmDelete();
  expect(localStorage.getItem(key)).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('Заметка удалена.');
});

it('drops identical conflicts and invalidates a pending deletion when the saved version changes', () => {
  render(<ScanPairNote {...pair} />);
  persist('Исходная');
  const key = localStorage.key(0)!;
  type('Черновик');
  localStorage.setItem(key, storedRaw('Общая'));
  announceStorage(key, storedRaw('Общая'));
  expect(screen.getByRole('alert')).toBeVisible();
  type('Общая');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('status')).not.toHaveTextContent('Черновик');
  fireEvent.click(remove());
  expect(screen.getByRole('alertdialog')).toBeVisible();
  localStorage.setItem(key, storedRaw('Новая'));
  announceStorage(key, storedRaw('Новая'));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(field()).toHaveValue('Новая');
  expect(localStorage.getItem(key)).toBe(storedRaw('Новая'));
});

it('does not lose a dirty draft when another tab deletes the note', () => {
  render(<ScanPairNote {...pair} />);
  persist('Сохранённый текст.');
  const key = localStorage.key(0)!;
  type('Черновик для восстановления.');
  act(() => {
    localStorage.removeItem(key);
  });
  announceStorage(key, null);
  expect(field()).toHaveValue('Черновик для восстановления.');
  expect(screen.getByRole('alert')).toHaveTextContent('Заметка удалена в другой вкладке');
  expect(screen.queryByRole('button', { name: 'Сохранить заметку' })).toBeNull();
  expect(localStorage.getItem(key)).toBeNull();
  expect(field()).toHaveValue('Черновик для восстановления.');
  fireEvent.click(screen.getByRole('button', { name: 'Принять удаление' }));
  expect(field()).toHaveValue('');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Заметка удалена в другой вкладке.');
});
