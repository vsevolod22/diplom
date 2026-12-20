import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type ComponentProps } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';
import type { ImageSuggestion } from '../../scanCreateSchema';
import { ScanImageDiscovery } from './ScanImageDiscovery';

type ScanImageDiscoveryProps = ComponentProps<typeof ScanImageDiscovery>;

const storageKey = workspacePreferenceStorageKey('recent-images', false, 'discovery-owner');
beforeEach(() => transitionScanSession('discovery-owner', new QueryClient()));
const recentNames = ['library/nginx', 'library/alpine', 'library/redis', 'library/postgres', 'library/node'];

function seedRecent(value: unknown) {
  localStorage.setItem(storageKey, JSON.stringify(value));
}

function storedRecent(): string[] {
  return JSON.parse(localStorage.getItem(storageKey) ?? '[]') as string[];
}

function renderDiscovery(overrides: Partial<ScanImageDiscoveryProps> = {}) {
  const changeDiscovery = vi.fn();
  const selectTarget = vi.fn();
  const pickerInput = createRef<HTMLInputElement>();
  const props: ScanImageDiscoveryProps = {
    demo: false,
    busy: false,
    repository: null,
    search: '',
    tagFilter: '',
    pickerInput,
    suggestions: [],
    repositories: [],
    imageReference: '',
    searchState: 'idle',
    pageState: null,
    nextCursor: null,
    retainedResults: false,
    changeDiscovery,
    selectTarget,
    onMore: vi.fn(),
    onRestart: vi.fn(),
    ...overrides,
  };
  const view = render(<ScanImageDiscovery {...props} />);

  return {
    input: screen.getByRole('combobox'),
    changeDiscovery,
    selectTarget,
    update: (next: Partial<ScanImageDiscoveryProps>) =>
      view.rerender(<ScanImageDiscovery {...props} {...next} />),
  };
}

function recentGroup() {
  return screen.getByRole('group', { name: 'Недавние запросы' });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('shows compact recents on empty focus instead of the blank-slate hint and never stores typed text', () => {
  seedRecent(recentNames.slice(0, 2));
  const { input, changeDiscovery } = renderDiscovery();

  fireEvent.focus(input);
  const recent = recentGroup();
  expect(within(recent).getAllByRole('button', { name: /^library\// })).toHaveLength(2);
  expect(screen.queryByText('Ищите репозиторий')).not.toBeInTheDocument();
  expect(input).toHaveAttribute('aria-expanded', 'false');

  fireEvent.change(input, { target: { value: 'library/private' } });
  expect(changeDiscovery).toHaveBeenCalledWith(null, 'library/private');
  expect(storedRecent()).toEqual(recentNames.slice(0, 2));
});

it('filters corrupt storage, deduplicates and keeps only the five newest valid public repositories', () => {
  seedRecent([
    recentNames[0],
    recentNames[1],
    'Not a repository',
    recentNames[0],
    recentNames[2],
    recentNames[3],
    recentNames[4],
    '../escape',
    'owner/name:tag',
    'UPPER/Case',
    'a/b/c',
  ]);
  const { input } = renderDiscovery();

  fireEvent.focus(input);
  const recent = recentGroup();
  expect(
    within(recent)
      .getAllByRole('button', { name: /^library\// })
      .map((button) => button.textContent),
  ).toEqual(recentNames);
  expect(within(recent).getAllByRole('button', { name: /^Удалить library\/.* из недавних$/ })).toHaveLength(
    5,
  );
});

it('remembers only an explicitly chosen public repository, moving duplicates to the front and dropping the sixth', () => {
  seedRecent(recentNames);
  const { input, changeDiscovery, selectTarget } = renderDiscovery({
    repositories: ['library/nginx', 'library/redis'],
  });

  fireEvent.focus(input);
  fireEvent.click(screen.getByRole('option', { name: /library\/redis/ }));

  expect(changeDiscovery).toHaveBeenCalledWith('library/redis', '', true);
  expect(selectTarget).not.toHaveBeenCalled();
  expect(storedRecent()).toEqual([
    'library/redis',
    'library/nginx',
    'library/alpine',
    'library/postgres',
    'library/node',
  ]);
});

it('does not remember a tag pick or a repository outside the public Hub profile', () => {
  seedRecent(['library/alpine']);
  const tag: ImageSuggestion = {
    label: 'nginx · 1.24',
    reference: 'registry-1.docker.io/library/nginx:1.24',
    scannable: true,
  };
  const { input } = renderDiscovery({
    repository: 'library/nginx',
    search: 'nginx',
    tagFilter: '',
    suggestions: [tag],
    imageReference: tag.reference,
  });

  fireEvent.focus(input);
  fireEvent.click(screen.getByRole('option', { name: /1\.24/ }));
  expect(storedRecent()).toEqual(['library/alpine']);
});

it('keeps the typed exact tag first in repository tags and selects it from the keyboard', async () => {
  const user = userEvent.setup();
  const reference = 'registry-1.docker.io/library/busybox:latest';
  const { input, selectTarget, update } = renderDiscovery({
    repository: 'library/busybox',
    tagFilter: 'latest',
    searchState: 'loading',
  });
  await user.click(input);
  expect(screen.queryByRole('button', { name: 'Использовать введённый адрес' })).not.toBeInTheDocument();

  update({ searchState: 'ready', suggestions: [{ label: 'busybox · latest', reference, scannable: false }] });
  const result = screen.getByRole('option', { name: 'latest' });
  expect(result).toHaveAttribute('data-exact', 'true');
  expect(result).not.toHaveTextContent('Точное совпадение');
  expect(result).not.toHaveTextContent('Введённый адрес');

  await user.keyboard('{Enter}');
  expect(selectTarget).toHaveBeenCalledExactlyOnceWith({
    label: 'busybox · latest',
    reference,
    scannable: false,
  });
  expect(input).toHaveFocus();
});

it('puts the typed exact tag first and distinct even when the loaded catalog page does not contain it', () => {
  const reference = 'registry-1.docker.io/library/nginx:alpine';
  const { input, selectTarget } = renderDiscovery({
    repository: null,
    search: 'nginx:alpine',
    tagFilter: '',
    searchState: 'ready',
    pageState: 'more-available',
    suggestions: [
      {
        label: 'stable-alpine3.24-perl',
        reference: 'registry-1.docker.io/library/nginx:stable-alpine3.24-perl',
        scannable: false,
      },
      { label: 'alpine-slim', reference: 'registry-1.docker.io/library/nginx:alpine-slim', scannable: false },
    ],
  });

  fireEvent.focus(input);
  const options = screen.getAllByRole('option');
  expect(options).toHaveLength(3);
  expect(options[0]).toHaveAccessibleName('library/nginx:alpine');
  expect(options[0]).toHaveAttribute('data-exact', 'true');
  expect(options[0]).not.toHaveTextContent('Введённый адрес');
  expect(options[0]).not.toHaveTextContent('Точное совпадение');
  expect(options[1]).not.toHaveAttribute('data-exact');
  const status = screen.getByRole('status', { name: 'Состояние поиска Docker Hub' });
  expect(status).not.toHaveTextContent('Точного совпадения');
  expect(status).not.toHaveTextContent('Введённый адрес');
  expect(screen.queryByRole('button', { name: 'Использовать введённый адрес' })).not.toBeInTheDocument();

  fireEvent.click(options[0]);
  expect(selectTarget).toHaveBeenCalledWith({ label: 'Введённый адрес', reference, scannable: false });
});

it('closes via Escape from clear without reopening when focus returns', async () => {
  const user = userEvent.setup();
  const { input } = renderDiscovery({
    search: 'nginx',
    searchState: 'ready',
    repositories: ['library/nginx'],
  });
  await user.click(input);
  await user.tab();
  expect(screen.getByRole('button', { name: 'Очистить поиск' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(input).toHaveValue('nginx');
});

it('reveals the end of a paste when loading starts without moving a caret in the middle', async () => {
  const search = 'library/nginx:stable-alpine';
  const { input, update } = renderDiscovery({ search });
  const field = input as HTMLInputElement;
  Object.defineProperty(field, 'scrollWidth', { value: 320 });
  await userEvent.setup().click(field);
  field.setSelectionRange(search.length, search.length);
  update({ searchState: 'loading' });
  expect(field.scrollLeft).toBe(320);
  update({ searchState: 'ready' });
  field.setSelectionRange(4, 4);
  field.scrollLeft = 0;
  update({ searchState: 'loading' });
  expect(field.scrollLeft).toBe(0);
});

it('keeps focus after the last page and ignores held Enter until a new press', () => {
  const { input, selectTarget, update } = renderDiscovery({
    search: 'nginx:1.30.9',
    searchState: 'ready',
    nextCursor: 'a'.repeat(48),
  });
  fireEvent.focus(input);
  screen.getByRole('button', { name: 'Показать ещё' }).focus();
  update({ nextCursor: null, pageState: 'terminal' });
  expect(input).toHaveFocus();
  fireEvent.keyDown(input, { key: 'Enter', repeat: true });
  expect(selectTarget).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(selectTarget).toHaveBeenCalledTimes(1);
});

it('keeps a valid long tag selectable without treating it as confirmed by the registry', () => {
  const tag = 'a'.repeat(65);
  const { input, selectTarget } = renderDiscovery({ repository: 'acme/widget', tagFilter: tag });
  fireEvent.focus(input);
  expect(screen.getByRole('option', { name: tag })).toBeVisible();
  expect(input).toHaveAccessibleDescription(/64 символами.*Enter/);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(selectTarget).toHaveBeenCalledWith(
    expect.objectContaining({
      reference: `registry-1.docker.io/acme/widget:${tag}`,
      scannable: false,
    }),
  );
});

it.each([' alpine', 'alpine '])('matches a tag with an outside space: %s', (tagFilter) => {
  const { input, selectTarget } = renderDiscovery({
    repository: 'library/nginx',
    tagFilter,
    searchState: 'ready',
  });
  fireEvent.focus(input);
  expect(screen.getByRole('option', { name: 'alpine' })).toHaveAttribute('data-exact', 'true');
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(selectTarget).toHaveBeenCalledWith(
    expect.objectContaining({ reference: 'registry-1.docker.io/library/nginx:alpine' }),
  );
});

it('shows actual versions for an Alpine shortcut and keeps the selected tag first', () => {
  const { input } = renderDiscovery({
    search: 'alpine 3.2',
    searchState: 'ready',
    suggestions: [
      { label: '3.20', reference: 'registry-1.docker.io/library/alpine:3.20', scannable: false },
      { label: '3.2', reference: 'registry-1.docker.io/library/alpine:3.2', scannable: false },
    ],
  });
  fireEvent.focus(input);
  expect(screen.getAllByRole('option').map((row) => row.textContent)).toEqual([
    'library/alpine:3.2',
    'library/alpine:3.20',
  ]);
});

it('distinguishes a digest from a tag and offers the manual input', () => {
  const onOpenManual = vi.fn();
  const { input } = renderDiscovery({ search: `nginx@sha256:${'a'.repeat(64)}`, onOpenManual });
  expect(input).toHaveAccessibleName('Адрес Docker Hub с SHA-256');
  expect(input).toHaveAccessibleDescription(/SHA-256 вручную/);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть ручной ввод' }));
  expect(onOpenManual).toHaveBeenCalledOnce();
});

it('repeats a recent through changeDiscovery from the keyboard and returns focus on Escape', async () => {
  seedRecent(['library/nginx', 'library/alpine']);
  const user = userEvent.setup();
  const { input, changeDiscovery } = renderDiscovery();

  await user.click(input);
  await user.tab();
  expect(screen.getByRole('button', { name: 'Очистить' })).toHaveFocus();
  await user.tab();
  const repeat = screen.getByRole('button', { name: 'library/nginx' });
  expect(repeat).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(changeDiscovery).toHaveBeenCalledWith('library/nginx', '', true);

  await user.click(input);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('group', { name: 'Недавние запросы' })).not.toBeInTheDocument();
  expect(input).toHaveFocus();
});

it('keeps Escape inert during IME composition', () => {
  seedRecent(['library/nginx']);
  const { input } = renderDiscovery();

  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'Escape', isComposing: true });
  expect(recentGroup()).toBeInTheDocument();

  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('group', { name: 'Недавние запросы' })).not.toBeInTheDocument();
});

it('removes one recent with focus on its neighbour, then clears all and returns focus to search', () => {
  seedRecent(recentNames.slice(0, 3));
  const { input } = renderDiscovery();

  fireEvent.focus(input);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить library/alpine из недавних' }));

  expect(storedRecent()).toEqual(['library/nginx', 'library/redis']);
  expect(
    screen.queryByRole('button', { name: 'Удалить library/alpine из недавних' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Удалить library/redis из недавних' })).toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
  expect(storedRecent()).toEqual([]);
  expect(screen.queryByRole('group', { name: 'Недавние запросы' })).not.toBeInTheDocument();
  expect(input).toHaveFocus();
  expect(screen.getByText('Ищите репозиторий')).toBeInTheDocument();
});
