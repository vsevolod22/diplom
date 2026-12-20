import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { useFindingsVisit } from './findingsVisit';

it('restores findings choices only for the same scan, session and history entry', () => {
  const client = new QueryClient();
  const login = (owner: string) => {
    transitionScanSession(owner, client, true);

    return ['live-scans', scanSession().generation, owner] as const;
  };
  const selection = {
    category: 'cve',
    query: { view: 'report-v1', sort: 'severity:asc' },
    finding: { id: 'row-1', updatedAt: '2026-01-01' },
  } as const;
  const visit = (scope: readonly (string | number)[], id = 'scan-1', key = 'report') => {
    const hook = renderHook(() => useFindingsVisit(scope, id, false), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[{ pathname: '/', key }]}>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    });
    const current = hook.result.current;
    hook.unmount();

    return current;
  };
  try {
    const scope = login('one');
    const first = visit(scope);
    act(() => first.remember(selection));
    expect(visit(scope).initial).toEqual(selection);
    expect(visit(scope, 'scan-2').initial).toBeUndefined();
    expect(visit(scope, 'scan-1', 'fresh').initial).toBeUndefined();
    expect(visit(login('two')).initial).toBeUndefined();
    const next = login('one');
    act(() => first.remember(selection));
    expect(visit(next).initial).toBeUndefined();
    expect(client.getQueryData([...scope, 'findings-visit', 'scan-1', 'report'])).toBeUndefined();
  } finally {
    transitionScanSession(null, client, true);
    client.clear();
  }
});
