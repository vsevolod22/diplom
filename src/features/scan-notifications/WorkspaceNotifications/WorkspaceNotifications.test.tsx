import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';
import { observe, parse } from '../events';
import { WorkspaceNotifications } from './WorkspaceNotifications';

const client = new QueryClient();
const scanId = crypto.randomUUID();
const now = '2026-01-01T00:00:00Z';

afterEach(() => {
  cleanup();
  transitionScanSession(null, client);
  client.clear();
  localStorage.clear();
});

it('advances pending notices without reopening cleared items until a terminal update', () => {
  const rows = (...states: string[]) => states.map((state) => ({ scanId, state }));
  const queued = observe([], rows('queued'), now);
  const running = observe(queued, rows('running', 'queued'), now);
  expect(running).toMatchObject([{ state: 'running', read: true }]);
  const cleared = [{ ...running[0], hidden: true }];
  const cancelling = observe(cleared, rows('cancelling', 'running'), now);
  expect(cancelling).toMatchObject([{ state: 'cancelling', hidden: true }]);
  const done = observe(cancelling, rows('cancelled', 'queued'), now);
  expect(done).toMatchObject([{ state: 'cancelled', hidden: false, read: false }]);
  expect(parse([done[0], null, { ...done[0], read: true }])).toEqual([{ ...done[0], read: true }]);
});

it('reconciles GitHub pages with detail only within the current owner and generation', () => {
  transitionScanSession('first', client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><WorkspaceNotifications /></MemoryRouter>
    </QueryClientProvider>,
  );
  const key = workspacePreferenceStorageKey('notifications', false);
  const records = () => parse(JSON.parse(localStorage.getItem(key) ?? '[]'));
  const scope = ['live-scans', scanSession().generation, 'first', 'github'];
  const list = (state: string) => {
    act(() => {
      client.setQueryData([...scope, 'list'], { pages: [null, { scans: [{ scanId, state }] }] });
    });
  };
  act(() => {
    client.setQueryData([...scope, 'detail', scanId], { scanId, state: 'queued' });
  });
  list('running');
  expect(records()).toMatchObject([{ source: 'github', state: 'running' }]);
  list('completed');
  expect(records()).toMatchObject([{ source: 'github', state: 'completed', read: false }]);
  act(() => transitionScanSession('second', client));
  const late = () => {
    act(() => {
      client.setQueryData([...scope, 'list'], { pages: [{ scans: [{ scanId: crypto.randomUUID(), state: 'running' }] }] });
    });
  };
  late();
  expect(localStorage.getItem(workspacePreferenceStorageKey('notifications', false))).toBeNull();
  act(() => transitionScanSession('first', client));
  late();
  expect(records()).toHaveLength(1);
});
