import '@testing-library/jest-dom/vitest';
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { readPendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';

const target = 'registry-1.docker.io/acme/widget:ReleaseCandidate';
const clients: QueryClient[] = [];
const policy = {
  pageSize: 12,
  maxPages: 5,
  maxCandidates: 60,
  maxActivePerProcess: 8,
  maxActivePerSubject: 2,
  maxRequestsPerSubject: 30,
  rateWindowMs: 60_000,
  maxSessions: 1024,
  maxRateEntries: 1024,
  scope: 'process-local',
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
function page(kind: 'repository' | 'tag', name = 'acme/widget', second = false) {
  return {
    items: [
      {
        label: kind === 'repository' ? name : 'ReleaseCandidate',
        reference: kind === 'repository' ? `registry-1.docker.io/${name}:latest` : target,
        scannable: false,
        eligibility: 'public-hub-profile',
        reason: 'PUBLIC_HUB_REQUIRES_PREFLIGHT',
        kind,
        tagConfirmed: kind === 'tag',
        checks: { secret: false, sbom: false, vuln: 'unsupported' },
      },
    ],
    nextCursor: kind === 'repository' && !second ? 'a'.repeat(48) : null,
    state: kind === 'repository' && !second ? 'more-available' : 'terminal',
    loaded: second ? 2 : 1,
    pages: second ? 2 : 1,
    policy,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

const eligibleResponse = (imageReference: string) =>
  response({
    imageReference,
    eligible: true,
    reason: 'READY',
    eligibility: 'public-hub-profile',
    allowedCheckSets: [['secret'], ['secret', 'config']],
  });
function api() {
  const trace: Array<{
    path: string;
    method: string;
    body: unknown;
    credentials: unknown;
    cache: unknown;
    redirect: unknown;
    headers: unknown;
  }> = [];
  const posts: Array<{ imageReference: string; scope: string; checks: string[]; idempotencyKey: string }> =
    [];
  let discover: (url: URL) => Response | Promise<Response> = (url) =>
    response(
      page(
        url.searchParams.has('repository') ? 'tag' : 'repository',
        url.searchParams.has('cursor') ? 'acme/other' : 'acme/widget',
        url.searchParams.has('cursor'),
      ),
    );
  let create: () => Response | Promise<Response> = () => response({ errorCode: 'SCANNER_UNAVAILABLE' }, 503);
  const eligibility = vi.fn<(imageReference: string) => Response | Promise<Response>>(eligibleResponse);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
      trace.push({
        path,
        method: init?.method ?? 'GET',
        body,
        credentials: init?.credentials,
        cache: init?.cache,
        redirect: init?.redirect,
        headers: init?.headers,
      });

      if (path.startsWith('/api/v1/browser/runtime/')) {
        return response({}, 404);
      }

      if (path.startsWith('/api/v1/browser/scans/images?')) {
        return discover(new URL(path, 'https://parity.invalid'));
      }

      if (path === '/api/v1/browser/scans/images/eligibility') {
        return eligibility((body as { imageReference: string }).imageReference);
      }

      if (path === '/api/v1/browser/scans' && init?.method === 'POST') {
        posts.push(body as (typeof posts)[number]);

        return create();
      }

      throw new Error(`Unexpected characterization request: ${path}`);
    }),
  );

  return {
    trace,
    posts,
    eligibility,
    discover: (next: typeof discover) => {
      discover = next;
    },
    create: (next: typeof create) => {
      create = next;
    },
  };
}

function createLiveFixture() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  transitionScanSession('refactor-create-owner', client, true);
  const session = scanSession();
  const live: LiveContext = {
    scope: ['live-scans', session.generation, session.subject!],
    transport: createAuthorizedScanTransport({
      subject: session.subject!,
      currentSubject: () => (scanSession().generation === session.generation ? scanSession().subject : null),
    }),
  };

  return { client, live };
}

function mount(strict = false) {
  const { client, live } = createLiveFixture();
  const tree = (visible: boolean, context = live) => {
    const content = (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/scans/new']}>
          <LiveScanContext.Provider key={context.scope.join(':')} value={context}>
            {visible ? <ScanCreatePage /> : null}
          </LiveScanContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    return strict ? <StrictMode>{content}</StrictMode> : content;
  };
  const view = render(tree(true));

  return {
    ...view,
    client,
    live,
    show: (visible: boolean, context = live) => view.rerender(tree(visible, context)),
  };
}

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
function manual() {
  fireEvent.click(screen.getByText('Указать адрес вручную', { selector: 'summary' }));

  return screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
}

function expectNoConfirmation() {
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
}

// Hash the complete DOM (including portals), live form properties and focus. Only generated Radix IDs
// are mapped: literal IDs, relationships, text, classes, attributes and node order remain evidence.
function capture(name: string, trace: ReturnType<typeof api>['trace']) {
  const ids = new Map<string, string>();
  const generated = (value: string) =>
    value.replace(/radix-[^\s]+/g, (id) => {
      if (!ids.has(id)) {
        ids.set(id, `radix-generated-${ids.size}`);
      }

      return ids.get(id)!;
    });
  const walk = (node: Node): unknown =>
    node instanceof Element
      ? {
          tag: node.tagName,
          attributes: [...node.attributes]
            .map((attribute) => [attribute.name, generated(attribute.value)])
            .sort(([a], [b]) => a.localeCompare(b)),
          value:
            node instanceof HTMLInputElement ||
            node instanceof HTMLTextAreaElement ||
            node instanceof HTMLSelectElement
              ? node.value
              : undefined,
          checked: node instanceof HTMLInputElement ? node.checked : undefined,
          children: [...node.childNodes].map(walk),
        }
      : { type: node.nodeType, text: node.textContent };
  const dom = JSON.stringify({
    body: walk(document.body),
    focus:
      document.activeElement?.getAttribute('id') ??
      document.activeElement?.getAttribute('class') ??
      document.activeElement?.tagName,
  });

  // Optional local evidence is not used as the assertion oracle and is never auto-accepted.
  if (existsSync('test-results/refactor56')) {
    writeFileSync(
      `test-results/refactor56/parity-${name}.json`,
      JSON.stringify({ dom: JSON.parse(dom), trace }, null, 2),
    );
  }

  return [name, createHash('sha256').update(dom).digest('hex')];
}

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-11T23:33:45Z'));
  let uuid = 0;
  vi.spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++uuid).padStart(12, '0')}`,
  );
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('characterizes wrapperless DOM, disclosures/dialog, pagination, consent and the ordered preview and create requests', async () => {
  const server = api();
  mount();
  await tick();
  const states = [capture('initial', server.trace)];
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'acme/widget' } });
  await tick(349);
  expect(server.trace.filter((call) => call.path.includes('images?'))).toHaveLength(0);
  await tick(1);
  states.push(capture('repositories', server.trace));
  const more = screen.getByRole('button', { name: 'Показать ещё' });
  more.focus();
  fireEvent.click(more, { detail: 0 });
  await tick();
  states.push(capture('second-page', server.trace));
  fireEvent.click(screen.getByRole('option', { name: /^acme\/widget/ }));
  await tick(350);
  expect(screen.getByRole('combobox', { name: 'Версия образа (тег)' })).toHaveFocus();
  states.push(capture('tags', server.trace));
  fireEvent.click(screen.getByRole('option', { name: /ReleaseCandidate/ }));
  await tick(1999);
  expect(server.eligibility).not.toHaveBeenCalled();
  await tick(1);
  expect(server.eligibility).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Тестовые образы', { selector: 'summary' }));
  const input = manual();
  fireEvent.change(input, { target: { value: 'acme/widget:ReleaseCandidate' } });
  fireEvent.blur(input);
  await tick(150);
  expect(input).toHaveValue(target);
  expectNoConfirmation();
  fireEvent.click(screen.getByRole('checkbox', { name: /^Настройки/ }));
  await tick(2000);
  expect(server.posts).toHaveLength(0);
  states.push(capture('ready', server.trace));
  const pending = deferred<Response>();
  server.create(() => pending.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(server.posts).toHaveLength(1);
  states.push(capture('submitting', server.trace));
  const beforeDialog = server.trace.length;
  fireEvent.click(screen.getByRole('button', { name: 'Ограничения проверки' }));
  await tick();
  states.push(capture('dialog', server.trace));
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  await tick();
  expect(server.trace).toHaveLength(beforeDialog);
  await act(async () => pending.resolve(response({ errorCode: 'SCANNER_UNAVAILABLE' }, 503)));
  await tick();
  states.push(capture('uncertain', server.trace));
  expect(readPendingCreateIntent(scanSession())?.key).toBe(server.posts[0].idempotencyKey);
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "initial",
        "afe39e1f65e4e3dae359a494356dda687885272ceeced7bf38cfb073f946c9e4",
      ],
      [
        "repositories",
        "b8198bf18353aca33d51aca9003a774b61581740ae524d4be350d5e0e68f4fda",
      ],
      [
        "second-page",
        "25be1bba721e6e52452ce90787c50f1573c96a375bd56def87b366f1abae6e76",
      ],
      [
        "tags",
        "f635a0ddb777580e12f1499e3f2f957fc6310677dd4722173bf03d2dff5adde8",
      ],
      [
        "ready",
        "df49640db8570a172bcc52145fdff6dac315f00d2b02be75d212ee0b2d18318d",
      ],
      [
        "submitting",
        "c90569f8a4cc7841d65eba0efd47b42657288c8bf0d52f4bc7a06e7e6a8c3043",
      ],
      [
        "dialog",
        "b85aee1a64732d32c3b1970f91f4e78fbab533a6fc1765cc26ba7a0250361684",
      ],
      [
        "uncertain",
        "bd43b6655ae397f5cd9d17633993fb62913439449c935e7e4523fbdf855e31f0",
      ],
    ]
  `);
  expect(server.trace).toMatchInlineSnapshot(`
    [
      {
        "body": null,
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "accept": "application/json",
        },
        "method": "GET",
        "path": "/api/v1/browser/scans/images?q=acme%2Fwidget&generation=00000000-0000-4000-8000-000000000002",
        "redirect": "error",
      },
      {
        "body": null,
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "accept": "application/json",
        },
        "method": "GET",
        "path": "/api/v1/browser/scans/images?q=acme%2Fwidget&generation=00000000-0000-4000-8000-000000000002&cursor=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "redirect": "error",
      },
      {
        "body": null,
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "accept": "application/json",
        },
        "method": "GET",
        "path": "/api/v1/browser/scans/images?q=&repository=acme%2Fwidget&generation=00000000-0000-4000-8000-000000000003",
        "redirect": "error",
      },
      {
        "body": {
          "checks": [
            "secret",
          ],
          "imageReference": "registry-1.docker.io/acme/widget:ReleaseCandidate",
        },
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "content-type": "application/json",
        },
        "method": "POST",
        "path": "/api/v1/browser/scans/images/eligibility",
        "redirect": "error",
      },
      {
        "body": {
          "checks": [
            "secret",
            "config",
          ],
          "imageReference": "registry-1.docker.io/acme/widget:ReleaseCandidate",
        },
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "content-type": "application/json",
        },
        "method": "POST",
        "path": "/api/v1/browser/scans/images/eligibility",
        "redirect": "error",
      },
      {
        "body": {
          "checks": [
            "secret",
            "config",
          ],
          "idempotencyKey": "00000000-0000-4000-8000-000000000004",
          "imageReference": "registry-1.docker.io/acme/widget:ReleaseCandidate",
          "scope": "image",
        },
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "Content-Type": "application/json",
        },
        "method": "POST",
        "path": "/api/v1/browser/scans",
        "redirect": "error",
      },
    ]
  `);
});

it.each(['manual', 'catalog'] as const)(
  'leaves IME Enter native in the %s input but blocks its implicit submit',
  async (field) => {
    const server = api();
    mount();
    const address = manual();
    fireEvent.change(address, { target: { value: target } });
    await tick(2000);
    const form = screen.getByRole('form', { name: 'Параметры скана' });
    const launch = screen.getByRole('button', { name: 'Запустить проверку' });
    expect(launch).toBeEnabled();
    const input = field === 'manual' ? address : screen.getByRole('combobox');
    input.focus();
    const before = server.trace.length;
    for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
      expect(fireEvent.keyDown(input, { key: 'Enter', ...composition })).toBe(true);
      // Synthetic keydown does not run the browser's implicit submission algorithm.
      expect(
        fireEvent(form, new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: launch })),
      ).toBe(false);
      await tick(150);
      expect(server.trace).toHaveLength(before);
      expect(server.posts).toHaveLength(0);
      expect(launch).toBeEnabled();
    }
    launch.focus();
    fireEvent.click(launch);
    await tick();
    expect(server.posts).toHaveLength(1);
  },
);

it('remounts the picker for repository tags without replacing the open manual disclosure or its input', async () => {
  const server = api();
  mount();
  await tick();
  const input = manual();
  const disclosure = input.closest('details');
  const repositories = screen.getByRole('combobox');
  fireEvent.change(repositories, { target: { value: 'acme/widget' } });
  await tick(350);
  fireEvent.click(screen.getByRole('option', { name: /^acme\/widget/ }));
  await tick(350);

  const tags = screen.getByRole('combobox', { name: 'Версия образа (тег)' });
  expect(tags).not.toBe(repositories);
  expect(tags).toHaveFocus();
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toBe(input);
  expect(disclosure).toHaveAttribute('open');
  expect(server.posts).toHaveLength(0);
});

it('characterizes StrictMode remount recovery: fresh preflight on launch and the original idempotency key', async () => {
  const server = api();
  const view = mount(true);
  await tick();
  fireEvent.change(manual(), { target: { value: target } });
  await tick(2000);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(server.posts).toHaveLength(1);
  const original = { ...server.posts[0] };
  view.show(false);
  await tick();
  view.show(true);
  await tick();
  const beforeManual = server.trace.length;
  const states = [capture('restored', server.trace)];
  expectNoConfirmation();
  fireEvent(window, new Event('focus'));
  fireEvent(window, new Event('online'));
  await tick(2500);
  expect(server.trace).toHaveLength(beforeManual);
  fireEvent.submit(screen.getByRole('form', { name: 'Параметры скана' }));
  await tick();
  expect(server.posts).toHaveLength(1);
  expect(server.trace).toHaveLength(beforeManual);
  states.push(capture('implicit-submit-blocked', server.trace));
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(server.posts).toHaveLength(2);
  expect(server.posts[1]).toEqual(original);
  states.push(capture('replayed', server.trace));
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "restored",
        "83f5f106ee642d646032d1f0938fb7eba948b38653c31de0220abf8f4cde2aa6",
      ],
      [
        "implicit-submit-blocked",
        "83f5f106ee642d646032d1f0938fb7eba948b38653c31de0220abf8f4cde2aa6",
      ],
      [
        "replayed",
        "98dc921f93f880b06374ff4f3cb0c5f6998369b237a0f7de81447f96d50976c9",
      ],
    ]
  `);
  expect(server.trace).toMatchInlineSnapshot(`
    [
      {
        "body": {
          "checks": [
            "secret",
          ],
          "imageReference": "registry-1.docker.io/acme/widget:ReleaseCandidate",
        },
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "content-type": "application/json",
        },
        "method": "POST",
        "path": "/api/v1/browser/scans/images/eligibility",
        "redirect": "error",
      },
      {
        "body": {
          "checks": [
            "secret",
          ],
          "idempotencyKey": "00000000-0000-4000-8000-000000000003",
          "imageReference": "registry-1.docker.io/acme/widget:ReleaseCandidate",
          "scope": "image",
        },
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "Content-Type": "application/json",
        },
        "method": "POST",
        "path": "/api/v1/browser/scans",
        "redirect": "error",
      },
      {
        "body": {
          "checks": [
            "secret",
          ],
          "imageReference": "registry-1.docker.io/acme/widget:ReleaseCandidate",
        },
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "content-type": "application/json",
        },
        "method": "POST",
        "path": "/api/v1/browser/scans/images/eligibility",
        "redirect": "error",
      },
      {
        "body": {
          "checks": [
            "secret",
          ],
          "idempotencyKey": "00000000-0000-4000-8000-000000000003",
          "imageReference": "registry-1.docker.io/acme/widget:ReleaseCandidate",
          "scope": "image",
        },
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "Content-Type": "application/json",
        },
        "method": "POST",
        "path": "/api/v1/browser/scans",
        "redirect": "error",
      },
    ]
  `);
});

it('settles a delayed scanner refusal after leaving, so a report can be repeated with its own checks', async () => {
  const server = api();
  const pending = deferred<Response>();
  server.create(() => pending.promise);
  const { client, live } = createLiveFixture();
  const scanId = '00000000-0000-4000-8000-000000000033';
  const imageReference = `registry-1.docker.io/library/nginx@sha256:${'a'.repeat(64)}`;
  client.setQueryData([...live.scope, 'scan', scanId], {
    scanId,
    state: 'partial',
    imageReference,
    checks: ['secret', 'config'],
  });
  const router = createMemoryRouter(
    [
      { path: '/scans/new', element: <ScanCreatePage /> },
      { path: '/scans', element: <p>Scan history</p> },
    ],
    { initialEntries: ['/scans/new'] },
  );
  render(
    <QueryClientProvider client={client}>
      <LiveScanContext.Provider value={live}>
        <RouterProvider router={router} />
      </LiveScanContext.Provider>
    </QueryClientProvider>,
  );
  fireEvent.change(manual(), { target: { value: target } });
  await tick(2000);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(server.posts).toHaveLength(1);
  await act(async () => {
    await router.navigate('/scans');
  });
  await act(async () => pending.resolve(response({ errorCode: 'SCANNER_UNAVAILABLE' }, 503)));
  await tick();
  expect(readPendingCreateIntent(scanSession())?.refusal?.reason).toBe('unavailable');
  await act(async () => {
    await router.navigate(`/scans/new?repeat=${scanId}`, { state: { repeatImageScan: scanId } });
  });
  await tick(2000);
  expect(screen.getByText(`Выбранный адрес: ${imageReference}`)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Секреты+USER' })).toHaveAttribute('aria-pressed', 'true');
  expect(server.eligibility).toHaveBeenLastCalledWith(imageReference);
  expect(server.posts).toHaveLength(1);
});

it('keeps a late create receipt after leaving the form without redirecting or launching again', async () => {
  const server = api();
  const pending = deferred<Response>();
  server.create(() => pending.promise);
  const { client, live } = createLiveFixture();
  const create = vi.spyOn(live.transport, 'create');
  const router = createMemoryRouter(
    [
      { path: '/scans/new', element: <ScanCreatePage /> },
      { path: '/scans', element: <p>Scan history</p> },
      { path: '/scans/:scanId', element: <p>Scan report</p> },
    ],
    { initialEntries: ['/scans/new'] },
  );
  render(
    <QueryClientProvider client={client}>
      <LiveScanContext.Provider value={live}>
        <RouterProvider router={router} />
      </LiveScanContext.Provider>
    </QueryClientProvider>,
  );

  fireEvent.change(manual(), { target: { value: target } });
  await tick(2000);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(server.posts).toHaveLength(1);

  fireEvent.click(screen.getByRole('link', { name: 'Мои проверки' }));
  await tick();
  expect(screen.queryByRole('form', { name: 'Параметры скана' })).not.toBeInTheDocument();

  const scanId = '00000000-0000-4000-8000-000000000063';
  await act(async () => pending.resolve(response({ scanId }, 202)));
  // The transport still accepts this receipt; it is stale only to the unmounted form.
  await expect(create.mock.results[0].value).resolves.toEqual({ scanId });
  expect(router.state.location.pathname).toBe('/scans');

  await act(async () => {
    await router.navigate(-1);
  });
  await tick(500);
  expect(router.state.location.pathname).toBe('/scans/new');
  expectNoConfirmation();
  expect(readPendingCreateIntent(scanSession())?.key).toBe(server.posts[0].idempotencyKey);
  expect(server.posts).toHaveLength(1);

  const readsAndWrites = server.trace.length;
  expect(screen.getByRole('button', { name: 'Запустить заново' })).toBeEnabled();
  fireEvent.click(screen.getByRole('link', { name: 'Открыть отчёт' }));
  await tick();
  expect(router.state.location.pathname).toBe(`/scans/${scanId}`);
  expect(server.trace).toHaveLength(readsAndWrites);
  expect(server.posts).toHaveLength(1);
});

it('characterizes stale discovery and owner-key remount with abort-ignoring responses', async () => {
  const server = api();
  const old = deferred<Response>();
  const view = mount();
  await tick();
  server.discover(() => old.promise);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'old' } });
  await tick(350);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } });
  await tick();
  await act(async () => old.resolve(response(page('repository', 'stale/repository'))));
  await tick();
  expect(screen.queryByRole('option', { name: /stale\/repository/ })).toBeNull();
  const states = [capture('cleared', server.trace)];
  const late = deferred<Response>();
  server.discover(() => late.promise);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'next' } });
  await tick(350);
  transitionScanSession('refactor-next-owner', view.client, true);
  const session = scanSession();
  view.show(true, { ...view.live, scope: ['live-scans', session.generation, session.subject!] });
  await tick();
  await act(async () => late.resolve(response(page('repository', 'late/repository'))));
  await tick();
  expect(screen.queryByRole('option', { name: /late\/repository/ })).toBeNull();
  expectNoConfirmation();
  expect(server.posts).toHaveLength(0);
  states.push(capture('new-owner', server.trace));
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "cleared",
        "4b74add46050978011b3a970a82ef0f5c630d765d48b56a78141462bad7d991c",
      ],
      [
        "new-owner",
        "0bc1f277e08993c8407aa445060223864bad673ab0d1a9a21b2a4ab3395d0765",
      ],
    ]
  `);
  expect(server.trace).toMatchInlineSnapshot(`
    [
      {
        "body": null,
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "accept": "application/json",
        },
        "method": "GET",
        "path": "/api/v1/browser/scans/images?q=old&generation=00000000-0000-4000-8000-000000000002",
        "redirect": "error",
      },
      {
        "body": null,
        "cache": "no-store",
        "credentials": "same-origin",
        "headers": {
          "accept": "application/json",
        },
        "method": "GET",
        "path": "/api/v1/browser/scans/images?q=next&generation=00000000-0000-4000-8000-000000000004",
        "redirect": "error",
      },
    ]
  `);
});

it('keeps the active repository tags and picker focus when the previous repository responds late', async () => {
  const server = api();
  const pending = deferred<Response>();
  const repositories = page('repository');
  const tags = page('tag');
  const discover = vi.fn((url: URL) => {
    const repository = url.searchParams.get('repository');

    if (repository === 'acme/widget') {
      return pending.promise;
    }

    if (repository === 'acme/other') {
      return response({
        ...tags,
        items: [
          { ...tags.items[0], label: 'CurrentTag', reference: 'registry-1.docker.io/acme/other:CurrentTag' },
        ],
      });
    }

    return response({
      ...repositories,
      loaded: 2,
      items: [...repositories.items, ...page('repository', 'acme/other').items],
    });
  });
  server.discover(discover);
  mount();
  await tick();

  fireEvent.change(screen.getByRole('combobox', { name: 'Репозиторий Docker Hub' }), {
    target: { value: 'acme' },
  });
  await tick(350);
  fireEvent.click(screen.getByRole('option', { name: /^acme\/widget/ }));
  await tick(350);

  fireEvent.click(screen.getByRole('button', { name: 'Назад к репозиториям' }));
  await tick(350);
  fireEvent.click(screen.getByRole('option', { name: /^acme\/other/ }));
  const picker = screen.getByRole('combobox', { name: 'Версия образа (тег)' });
  fireEvent.click(picker);
  await tick(350);
  expect(screen.getByRole('option', { name: /^CurrentTag/ })).toBeVisible();
  expect(picker).toHaveFocus();
  expect(discover.mock.calls.map(([url]) => url.searchParams.get('repository'))).toEqual([
    null,
    'acme/widget',
    'acme/other',
  ]);

  await act(async () => pending.resolve(response(tags)));
  await tick();
  expect(screen.queryByRole('option', { name: /^ReleaseCandidate/ })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: /^CurrentTag/ })).toBeVisible();
  expect(picker).toHaveFocus();
});

it('characterizes demo DOM and manual validation without any request', async () => {
  const server = api();
  const client = new QueryClient();
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/demo/scans/new']}>
        <ScanCreatePage demo />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await tick();
  const states = [capture('demo', server.trace)];
  const input = manual();
  fireEvent.change(input, { target: { value: 'https://foreign.invalid/image:Tag' } });
  const useAddress = screen.getByRole('button', { name: 'Использовать адрес' });
  useAddress.focus();
  fireEvent.click(useAddress);
  await tick();
  expect(input).toBeInvalid();
  expect(input).toHaveFocus();
  expect(input).toHaveAccessibleDescription(/Укажите публичный образ Docker Hub с тегом/);
  expect(screen.getByRole('alert')).toHaveAttribute('id', 'image-reference-error');
  states.push(capture('demo-invalid', server.trace));
  fireEvent.change(input, { target: { value: 'nginx:1.24' } });
  expect(input).not.toBeInvalid();
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(useAddress);
  await tick();
  expect(input).toHaveValue('registry-1.docker.io/library/nginx:1.24');
  expect(server.trace).toEqual([]);
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "demo",
        "b35379daeb970201023d34f8f63ef8b2a88cee113d81115866fea01f3b363616",
      ],
      [
        "demo-invalid",
        "c8558e7e60d63cf8ac065dbd11649da7c7f8995a17c1d4b4b9f583390abbad2c",
      ],
    ]
  `);
});

it('serializes eligibility previews and keeps launch blocked after an old selection resolves', async () => {
  const server = api();
  const oldPreview = deferred<Response>();
  const currentPreview = deferred<Response>();
  const currentTarget = 'registry-1.docker.io/acme/other:CurrentTag';
  server.eligibility
    .mockImplementationOnce(() => oldPreview.promise)
    .mockImplementationOnce(() => currentPreview.promise);
  const previewRequests = () =>
    server.trace
      .filter((call) => call.path === '/api/v1/browser/scans/images/eligibility')
      .map(({ method, body }) => ({ method, body }));
  const oldRequest = { method: 'POST', body: { imageReference: target, checks: ['secret'] } };
  const currentRequest = {
    method: 'POST',
    body: { imageReference: currentTarget, checks: ['secret', 'config'] },
  };

  mount();
  await tick();
  const input = manual();
  const launch = screen.getByRole('button', { name: 'Запустить проверку' });
  fireEvent.change(input, { target: { value: target } });
  await tick(2000);
  expect(previewRequests()).toEqual([oldRequest]);
  expect(launch).toBeDisabled();

  fireEvent.change(input, { target: { value: currentTarget } });
  fireEvent.click(screen.getByRole('checkbox', { name: /^Настройки/ }));
  await tick(2000);
  expect(previewRequests()).toEqual([oldRequest]);
  expect(launch).toBeDisabled();

  await act(async () => oldPreview.resolve(eligibleResponse(target)));
  await tick();
  expect(previewRequests()).toEqual([oldRequest, currentRequest]);
  expect(document.getElementById('scan-launch-selection')).toHaveTextContent(currentTarget);
  expect(launch).toHaveAccessibleDescription('Проверяем доступность…');
  expect(launch).toHaveAccessibleName('Проверка доступности…');
  expect(launch.querySelector('.scan-create-page__spinner')).toBeVisible();
  expect(launch).toBeDisabled();

  await act(async () => currentPreview.resolve(eligibleResponse(currentTarget)));
  await tick();
  expect(launch).not.toHaveAccessibleDescription();
  expect(launch).toBeEnabled();
  expect(previewRequests()).toEqual([oldRequest, currentRequest]);
  expect(server.posts).toHaveLength(0);
});

it('keeps Launch focused and blocks duplicate activation during its preflight', async () => {
  const server = api();
  mount();
  await tick();
  fireEvent.change(manual(), { target: { value: target } });
  await tick(2000);
  expect(server.eligibility).toHaveBeenCalledTimes(1);
  const launch = screen.getByRole('button', { name: 'Запустить проверку' });
  expect(launch).toBeEnabled();

  const pending = deferred<Response>();
  server.eligibility.mockImplementationOnce(() => pending.promise);
  const receipt = deferred<Response>();
  server.create(() => receipt.promise);
  vi.setSystemTime(Date.now() + 30_001);
  launch.focus();
  fireEvent.click(launch);
  await tick(150);
  expect(server.eligibility).toHaveBeenCalledTimes(2);
  expect(launch).toHaveAttribute('aria-disabled', 'true');
  expect(launch).not.toHaveAttribute('disabled');
  expect(launch).toHaveFocus();
  expect(launch).toHaveAttribute('aria-busy', 'true');
  expect(server.posts).toHaveLength(0);

  fireEvent.click(launch);
  await tick(150);
  expect(server.eligibility).toHaveBeenCalledTimes(2);

  await act(async () => pending.resolve(eligibleResponse(target)));
  await tick();
  expect(launch).toHaveAttribute('aria-disabled', 'true');
  expect(launch).toHaveFocus();
  expectNoConfirmation();
  expect(server.posts).toHaveLength(1);
  await act(async () => receipt.resolve(response({ errorCode: 'SCANNER_UNAVAILABLE' }, 503)));
  expect(server.posts).toHaveLength(1);
  expect(launch).not.toHaveAttribute('aria-busy');
});
