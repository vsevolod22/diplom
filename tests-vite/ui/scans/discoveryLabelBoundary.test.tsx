import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageSearchSessions, type ImageSearchPage } from '../../../server/api/src/scans/image-search';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { publicImageReference, PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { parseCurrentList, parseCurrentStatus } from '@/shared/api/scans/scanTransport';

const owner = { id: 'label-boundary-owner', email: 'label-boundary@example.test' };
const hubPrefix = 'registry-1.docker.io/';
const longestRepository = `${'a'.repeat(128)}/${'b'.repeat(126)}`;
const longestTag = `R${'c'.repeat(127)}`;
const clients: QueryClient[] = [];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
type Fixture = { repository: string; tag: string; labelLength: number };
const maximum: Fixture = { repository: longestRepository, tag: longestTag, labelLength: 386 };

async function openActualCatalog(fixture: Fixture, changeResponse?: (page: ImageSearchPage) => void) {
  const reference = `${hubPrefix}${fixture.repository}:${fixture.tag}`;
  expect(publicImageReference.safeParse(reference).success).toBe(true);
  const requests: Array<{ path: string; method: string; body: Record<string, unknown> | null }> = [];
  let emittedTags: ImageSearchPage | undefined;
  const backend = new ImageSearchSessions(async (kind, query, page, repository) => {
    expect(page).toBe(1);

    if (kind === 'repositories') {
      expect(query).toBe('boundary');
      expect(repository).toBeUndefined();

      return { results: [{ repo_name: fixture.repository }], count: 1, next: null };
    }

    expect(repository).toBe(fixture.repository);
    expect(query).toBe('');

    return { results: [{ name: fixture.tag }], count: 1, next: null };
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      const url = new URL(input, 'https://label-boundary.invalid');
      requests.push({ path: url.pathname, method, body });

      if (input === '/api/v1/auth/me' && method === 'GET') {
        return json(owner);
      }

      if (url.pathname.startsWith('/api/v1/browser/runtime/') && method === 'GET') {
        return json({}, 404);
      }

      if (input === '/api/v1/browser/scans/images/eligibility' && method === 'POST') {
        expect(body?.imageReference).toBe(reference);

        return json({
          imageReference: reference,
          eligible: false,
          eligibility: 'unsupported',
          allowedCheckSets: [],
          reason: 'UNSUPPORTED_SCAN',
        });
      }

      if (url.pathname !== '/api/v1/browser/scans/images' || method !== 'GET') {
        throw new Error('Forbidden request in label boundary regression');
      }

      // Only upstream I/O is injected; the backend builds every suggestion and page.
      const result = await backend.search(
        owner.id,
        url.searchParams.get('q'),
        url.searchParams.get('generation'),
        url.searchParams.get('cursor') ?? undefined,
        url.searchParams.get('repository') ?? undefined,
      );

      if (url.searchParams.has('repository')) {
        emittedTags = result;
        const response = structuredClone(result);
        changeResponse?.(response);

        return json(response);
      }

      return json(result);
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/scans/new']}>
        <LiveScanSession>
          <ScanCreatePage />
        </LiveScanSession>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const search = await screen.findByRole('combobox', { name: 'Репозиторий Docker Hub' });
  fireEvent.change(search, { target: { value: 'boundary' } });
  const repository = await screen.findByRole('option', { name: new RegExp(`^${fixture.repository}`) });
  fireEvent.click(repository);
  await waitFor(() => expect(emittedTags).toBeDefined());
  expect(emittedTags!.items[0]).toMatchObject({
    label: `${fixture.repository} · ${fixture.tag}`,
    reference,
    kind: 'tag',
    tagConfirmed: true,
    scannable: false,
  });
  expect(emittedTags!.items[0].label).toHaveLength(fixture.labelLength);

  return { reference, requests };
}

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    transitionScanSession(null, client, true);
    client.clear();
  }
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('actual backend image labels at the picker boundary', () => {
  it.each([
    { repository: `${'a'.repeat(64)}/${'b'.repeat(63)}`, tag: `R${'c'.repeat(124)}`, labelLength: 256 },
    { repository: `${'a'.repeat(64)}/${'b'.repeat(64)}`, tag: `R${'c'.repeat(124)}`, labelLength: 257 },
    maximum,
  ])(
    'accepts the actual returned discovery label of $labelLength characters without authorizing launch',
    async (fixture) => {
      const { reference, requests } = await openActualCatalog(fixture);

      if (fixture.labelLength === 386) {
        expect(reference).toHaveLength(405);
      }

      const tag = await screen.findByRole('option', { name: new RegExp(`^${fixture.tag}`) });
      expect(screen.queryByRole('button', { name: 'Начать новый поиск' })).not.toBeInTheDocument();
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
      fireEvent.click(tag);
      fireEvent.click(screen.getByText('Указать адрес вручную', { selector: 'summary' }));
      expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toHaveValue(reference);
      await waitFor(
        () =>
          expect(requests.filter((request) => request.path.endsWith('/images/eligibility'))).toHaveLength(1),
        { timeout: 3500 },
      );
      expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
      expect(await screen.findByRole('button', { name: 'Измените образ или набор проверок' })).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Запустить проверку' })).not.toBeInTheDocument();
      expect(requests.filter((request) => request.method === 'POST').map((request) => request.path)).toEqual([
        '/api/v1/browser/scans/images/eligibility',
      ]);
      expect(requests.filter((request) => request.path === '/api/v1/browser/scans')).toHaveLength(0);
    },
  );

  it.each([
    [
      'label above the producer maximum',
      (page: ImageSearchPage) => {
        page.items[0].label += 'x';
      },
    ],
    [
      'empty label',
      (page: ImageSearchPage) => {
        page.items[0].label = '';
      },
    ],
    [
      'reason above its unchanged 256 limit',
      (page: ImageSearchPage) => {
        page.items[0].reason = 'x'.repeat(257);
      },
    ],
    [
      'tag above 128 characters',
      (page: ImageSearchPage) => {
        page.items[0].reference += 'x';
      },
    ],
    [
      'repository above 255 characters',
      (page: ImageSearchPage) => {
        page.items[0].reference = `${hubPrefix}${longestRepository}b:${longestTag}`;
      },
    ],
    [
      'cross-repository tag',
      (page: ImageSearchPage) => {
        page.items[0].reference = `${hubPrefix}other/image:${longestTag}`;
      },
    ],
    [
      'inconsistent tag confirmation',
      (page: ImageSearchPage) => {
        page.items[0].tagConfirmed = false;
      },
    ],
  ] as const)('keeps the existing rejection for %s', async (_name, changeResponse) => {
    const { requests } = await openActualCatalog(maximum, changeResponse);
    expect(await screen.findByRole('button', { name: 'Начать новый поиск' })).toBeEnabled();
    expect(screen.queryByRole('option', { name: new RegExp(`^${longestTag}`) })).not.toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('confirms existing list/status decoders already accept the maximum pinned target label', () => {
    const digest = `sha256:${'a'.repeat(64)}`;
    const pinned = `${hubPrefix}${longestRepository}@${digest}`;
    const scanId = '00000000-0000-4000-8000-000000000053';
    expect(pinned).toHaveLength(348);
    const page = parseCurrentList({
      scans: [{ scanId, state: 'queued', digest, platform: 'linux/amd64', targetLabel: pinned }],
      nextCursor: null,
    });
    expect(page.scans[0].targetLabel).toBe(pinned);
    expect(
      parseCurrentStatus({
        scanId,
        state: 'queued',
        digest,
        platform: 'linux/amd64',
        imageReference: pinned,
        profile: PUBLIC_IMAGE_PROFILE,
        result: null,
      }),
    ).toMatchObject({ imageReference: pinned, digest, platform: 'linux/amd64' });
  });
});
