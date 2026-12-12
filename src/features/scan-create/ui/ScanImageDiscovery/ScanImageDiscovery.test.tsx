import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';
import type { ImageSuggestion } from '../../scanCreateSchema';
import { ScanImageDiscovery } from './ScanImageDiscovery';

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
  render(<ScanImageDiscovery {...props} />);
  return {
    input: screen.getByRole('combobox'),
    changeDiscovery,
    selectTarget,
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
    recentNames[0], recentNames[1], 'Not a repository', recentNames[0], recentNames[2],
    recentNames[3], recentNames[4], '../escape', 'owner/name:tag', 'UPPER/Case', 'a/b/c',
  ]);
  const { input } = renderDiscovery();

  fireEvent.focus(input);
  const recent = recentGroup();
  expect(within(recent).getAllByRole('button', { name: /^library\// }).map(button => button.textContent))
    .toEqual(recentNames);
  expect(within(recent).getAllByRole('button', { name: /^Удалить library\/.* из недавних$/ })).toHaveLength(5);
});

it('remembers only an explicitly chosen public repository, moving duplicates to the front and dropping the sixth', () => {
  seedRecent(recentNames);
  const { input, changeDiscovery, selectTarget } = renderDiscovery({ repositories: ['library/nginx', 'library/redis'] });

  fireEvent.focus(input);
  fireEvent.click(screen.getByRole('option', { name: /library\/redis/ }));

  expect(changeDiscovery).toHaveBeenCalledWith('library/redis', '', true);
  expect(selectTarget).not.toHaveBeenCalled();
  expect(storedRecent()).toEqual([
    'library/redis', 'library/nginx', 'library/alpine', 'library/postgres', 'library/node',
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
  expect(screen.queryByRole('button', { name: 'Удалить library/alpine из недавних' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Удалить library/redis из недавних' })).toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
  expect(storedRecent()).toEqual([]);
  expect(screen.queryByRole('group', { name: 'Недавние запросы' })).not.toBeInTheDocument();
  expect(input).toHaveFocus();
  expect(screen.getByText('Ищите репозиторий')).toBeInTheDocument();
});
