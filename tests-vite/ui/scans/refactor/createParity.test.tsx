import '@testing-library/jest-dom/vitest';
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { readPendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';

const target = 'registry-1.docker.io/acme/widget:ReleaseCandidate';
const clients: QueryClient[] = [];
const policy = { pageSize: 12, maxPages: 5, maxCandidates: 60, maxActivePerProcess: 8,
  maxActivePerSubject: 2, maxRequestsPerSubject: 30, rateWindowMs: 60_000,
  maxSessions: 1024, maxRateEntries: 1024, scope: 'process-local' };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
});
function page(kind: 'repository' | 'tag', name = 'acme/widget', second = false) {
  return { items: [{ label: kind === 'repository' ? name : 'ReleaseCandidate',
    reference: kind === 'repository' ? `registry-1.docker.io/${name}:latest` : target,
    scannable: false, eligibility: 'public-hub-profile', reason: 'PUBLIC_HUB_REQUIRES_PREFLIGHT',
    kind, tagConfirmed: kind === 'tag', checks: { secret: false, sbom: false, vuln: 'unsupported' } }],
  nextCursor: kind === 'repository' && !second ? 'a'.repeat(48) : null,
  state: kind === 'repository' && !second ? 'more-available' : 'terminal',
  loaded: second ? 2 : 1, pages: second ? 2 : 1, policy };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const eligibleResponse = (imageReference: string) => response({
  imageReference, eligible: true, reason: 'READY', eligibility: 'public-hub-profile',
  allowedCheckSets: [['secret'], ['secret', 'config']],
});
function api() {
  const trace: Array<{ path: string; method: string; body: unknown; credentials: unknown; cache: unknown; redirect: unknown; headers: unknown }> = [];
  const posts: Array<{ imageReference: string; scope: string; checks: string[]; idempotencyKey: string }> = [];
  let discover: (url: URL) => Response | Promise<Response> = url => response(page(url.searchParams.has('repository') ? 'tag' : 'repository', url.searchParams.has('cursor') ? 'acme/other' : 'acme/widget', url.searchParams.has('cursor')));
  let create: () => Response | Promise<Response> = () => response({ errorCode: 'SCANNER_UNAVAILABLE' }, 503);
  const eligibility = vi.fn<(imageReference: string) => Response | Promise<Response>>(eligibleResponse);
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    trace.push({ path, method: init?.method ?? 'GET', body, credentials: init?.credentials,
      cache: init?.cache, redirect: init?.redirect, headers: init?.headers });
    if (path.startsWith('/api/v1/browser/runtime/')) return response({}, 404);
    if (path.startsWith('/api/v1/browser/scans/images?')) return discover(new URL(path, 'https://parity.invalid'));
    if (path === '/api/v1/browser/scans/images/eligibility') return eligibility((body as { imageReference: string }).imageReference);
    if (path === '/api/v1/browser/scans' && init?.method === 'POST') {
      posts.push(body as typeof posts[number]);
      return create();
    }
    throw new Error(`Unexpected characterization request: ${path}`);
  }));
  return { trace, posts, eligibility, discover: (next: typeof discover) => { discover = next; }, create: (next: typeof create) => { create = next; } };
}
function mount(strict = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  transitionScanSession('refactor-create-owner', client, true);
  const session = scanSession();
  const live: LiveContext = { scope: ['live-scans', session.generation, session.subject!],
    transport: createAuthorizedScanTransport({ subject: session.subject!, currentSubject: () => scanSession().generation === session.generation ? scanSession().subject : null }) };
  const tree = (visible: boolean, context = live) => {
    const content = <QueryClientProvider client={client}><MemoryRouter initialEntries={['/scans/new']}>
      <LiveScanContext.Provider key={context.scope.join(':')} value={context}>
        {visible ? <ScanCreatePage /> : null}
      </LiveScanContext.Provider>
    </MemoryRouter></QueryClientProvider>;
    return strict ? <StrictMode>{content}</StrictMode> : content;
  };
  const view = render(tree(true));
  return { ...view, client, live, show: (visible: boolean, context = live) => view.rerender(tree(visible, context)) };
}
const tick = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
function manual() {
  fireEvent.click(screen.getByText('Указать адрес вручную', { selector: 'summary' }));
  return screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
}
function consent() { return screen.getByRole('checkbox', { name: /Подтверждаю выбранную цель/ }); }

// Hash the complete DOM (including portals), live form properties and focus. Only generated Radix IDs
// are mapped: literal IDs, relationships, text, classes, attributes and node order remain evidence.
function capture(name: string, trace: ReturnType<typeof api>['trace']) {
  const ids = new Map<string, string>();
  const generated = (value: string) => value.replace(/radix-[^\s]+/g, id => {
    if (!ids.has(id)) ids.set(id, `radix-generated-${ids.size}`);
    return ids.get(id)!;
  });
  const walk = (node: Node): unknown => node instanceof Element ? {
    tag: node.tagName,
    attributes: [...node.attributes].map(attribute => [attribute.name, generated(attribute.value)]).sort(([a], [b]) => a.localeCompare(b)),
    value: node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement ? node.value : undefined,
    checked: node instanceof HTMLInputElement ? node.checked : undefined,
    children: [...node.childNodes].map(walk),
  } : { type: node.nodeType, text: node.textContent };
  const dom = JSON.stringify({ body: walk(document.body), focus: document.activeElement?.getAttribute('id') ?? document.activeElement?.getAttribute('class') ?? document.activeElement?.tagName });
  // Optional local evidence is not used as the assertion oracle and is never auto-accepted.
  if (existsSync('test-results/refactor56')) writeFileSync(`test-results/refactor56/parity-${name}.json`, JSON.stringify({ dom: JSON.parse(dom), trace }, null, 2));
  return [name, createHash('sha256').update(dom).digest('hex')];
}

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-11T23:33:45Z'));
  let uuid = 0;
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `00000000-0000-4000-8000-${String(++uuid).padStart(12, '0')}`);
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) { transitionScanSession(null, client, true); client.clear(); }
  sessionStorage.clear();
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

it('characterizes wrapperless DOM, disclosures/dialog, pagination, consent and fresh-before-create ordered requests', async () => {
  const server = api(); mount(); await tick();
  const states = [capture('initial', server.trace)];
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'acme/widget' } });
  await tick(349);
  expect(server.trace.filter(call => call.path.includes('images?'))).toHaveLength(0);
  await tick(1);
  states.push(capture('repositories', server.trace));
  const more = screen.getByRole('button', { name: 'Показать ещё' }); more.focus();
  fireEvent.click(more, { detail: 0 }); await tick();
  states.push(capture('second-page', server.trace));
  fireEvent.click(screen.getByRole('option', { name: /^acme\/widget/ })); await tick(350);
  expect(screen.getByRole('combobox', { name: 'Версия образа (тег)' })).toHaveFocus();
  states.push(capture('tags', server.trace));
  fireEvent.click(screen.getByRole('option', { name: /ReleaseCandidate/ })); await tick(150);
  fireEvent.click(screen.getByText('Тестовые образы', { selector: 'summary' }));
  const input = manual();
  fireEvent.change(input, { target: { value: 'acme/widget:ReleaseCandidate' } }); fireEvent.blur(input); await tick(150);
  expect(input).toHaveValue(target);
  fireEvent.click(consent());
  fireEvent.click(screen.getByRole('checkbox', { name: /^Настройки/ }));
  expect(consent()).not.toBeChecked(); await tick(150);
  fireEvent.click(consent());
  states.push(capture('ready', server.trace));
  const pending = deferred<Response>(); server.create(() => pending.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' })); await tick();
  expect(server.posts).toHaveLength(1);
  states.push(capture('submitting', server.trace));
  const beforeDialog = server.trace.length;
  fireEvent.click(screen.getByRole('button', { name: 'Ограничения проверки' })); await tick();
  states.push(capture('dialog', server.trace));
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' })); await tick();
  expect(server.trace).toHaveLength(beforeDialog);
  await act(async () => pending.resolve(response({ errorCode: 'SCANNER_UNAVAILABLE' }, 503))); await tick();
  states.push(capture('uncertain', server.trace));
  expect(readPendingCreateIntent(scanSession())?.key).toBe(server.posts[0].idempotencyKey);
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "initial",
        "b94ffa8526ad77b3a64f2bdfbd5136baf9038fec445f0e13d31ab9ee03ae310b",
      ],
      [
        "repositories",
        "08e441daade7daccce902cb3626962a74ed3424aa7a8ad65705879146165e385",
      ],
      [
        "second-page",
        "169034cf526abcdf35d1eca3816ed72d6a97f7809df7643a1149ca17b8d7043e",
      ],
      [
        "tags",
        "7ec600e1b5dc17d8edf9470067c7f36a7d152814345c8f965d4ea5b2e92d0375",
      ],
      [
        "ready",
        "f959531eeb74ad543e31189aaddf89afe783811ea21a311a256b50aed1222d0a",
      ],
      [
        "submitting",
        "f3852a1a12387fc9e444fb0278ca8e6c74e0b63a263ce96237ef14c18994eea0",
      ],
      [
        "dialog",
        "eed4f948dc3a972fd24166ab8479f2ac17051b21e60a87aef6808f3c345af432",
      ],
      [
        "uncertain",
        "2a639059179705add77a5bdb231a0bfd7c106a4f4b0f3ca5d5e50ec90ade1330",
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

it('characterizes StrictMode remount recovery: no automatic preflight/replay, manual approval and original idempotency key', async () => {
  const server = api(); const view = mount(true); await tick();
  fireEvent.change(manual(), { target: { value: target } }); await tick(150);
  fireEvent.click(consent()); fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' })); await tick();
  expect(server.posts).toHaveLength(1);
  const original = { ...server.posts[0] };
  view.show(false); await tick(); view.show(true); await tick();
  const beforeManual = server.trace.length;
  const states = [capture('restored', server.trace)];
  expect(consent()).not.toBeChecked();
  fireEvent(window, new Event('focus')); fireEvent(window, new Event('online')); await tick(500);
  expect(server.trace).toHaveLength(beforeManual);
  fireEvent.click(consent()); fireEvent.submit(screen.getByRole('form', { name: 'Параметры скана' })); await tick();
  expect(server.posts).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Проверить доступность снова' })); await tick(150);
  expect(consent()).not.toBeChecked();
  states.push(capture('manually-approved', server.trace));
  fireEvent.click(consent()); fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' })); await tick();
  expect(server.posts).toHaveLength(2); expect(server.posts[1]).toEqual(original);
  states.push(capture('replayed', server.trace));
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "restored",
        "43097f40bdbe4415e74e09ad35dd46af24ec6a468b27321c57aa8b4ca1daa501",
      ],
      [
        "manually-approved",
        "82ced816386b3c16f46d74bcfb2bbf3d22a7b514d6cfe36e016a7d9a79349993",
      ],
      [
        "replayed",
        "75e591ce31fe949625631e436223cc20a16a6d89bd9ca3a0672054666c45b4e4",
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

it('characterizes stale discovery and owner-key remount with abort-ignoring responses', async () => {
  const server = api(); const old = deferred<Response>(); const view = mount(); await tick();
  server.discover(() => old.promise);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'old' } }); await tick(350);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } }); await tick();
  await act(async () => old.resolve(response(page('repository', 'stale/repository')))); await tick();
  expect(screen.queryByRole('option', { name: /stale\/repository/ })).toBeNull();
  const states = [capture('cleared', server.trace)];
  const late = deferred<Response>(); server.discover(() => late.promise);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'next' } }); await tick(350);
  transitionScanSession('refactor-next-owner', view.client, true);
  const session = scanSession();
  view.show(true, { ...view.live, scope: ['live-scans', session.generation, session.subject!] }); await tick();
  await act(async () => late.resolve(response(page('repository', 'late/repository')))); await tick();
  expect(screen.queryByRole('option', { name: /late\/repository/ })).toBeNull();
  expect(consent()).not.toBeChecked(); expect(server.posts).toHaveLength(0);
  states.push(capture('new-owner', server.trace));
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "cleared",
        "5c1e9d2b4fe5a2de12ad1bf3671aa8a998026a8bab98414578809a1de07a4e88",
      ],
      [
        "new-owner",
        "5c1e9d2b4fe5a2de12ad1bf3671aa8a998026a8bab98414578809a1de07a4e88",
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

it('characterizes demo DOM and manual validation without any request', async () => {
  const server = api(); const client = new QueryClient(); clients.push(client);
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/demo/scans/new']}><ScanCreatePage demo /></MemoryRouter></QueryClientProvider>);
  await tick(); const states = [capture('demo', server.trace)];
  const input = manual();
  fireEvent.change(input, { target: { value: 'https://foreign.invalid/image:Tag' } });
  const useAddress = screen.getByRole('button', { name: 'Использовать адрес' });
  useAddress.focus();
  fireEvent.click(useAddress); await tick();
  expect(input).toBeInvalid();
  expect(input).toHaveFocus();
  expect(input).toHaveAccessibleDescription(/Укажите публичный образ Docker Hub с тегом/);
  expect(screen.getByRole('alert')).toHaveAttribute('id', 'image-reference-error');
  states.push(capture('demo-invalid', server.trace));
  fireEvent.change(input, { target: { value: 'nginx:1.24' } });
  expect(input).not.toBeInvalid();
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(useAddress); await tick();
  expect(input).toHaveValue('registry-1.docker.io/library/nginx:1.24');
  expect(server.trace).toEqual([]);
  expect(states).toMatchInlineSnapshot(`
    [
      [
        "demo",
        "9bb5810f66d731cd37604adc99ee9e064f3f3e68e4b032b693c757506c8163f4",
      ],
      [
        "demo-invalid",
        "d5a6fb6f7187619f0027679e158b077d77b91459598ba41743474f5fef6d33c3",
      ],
    ]
  `);
});

it('keeps eligibility Retry focused and blocks duplicate activation while its request is pending', async () => {
  const server = api(); mount(); await tick();
  fireEvent.change(manual(), { target: { value: target } }); await tick(150);
  expect(server.eligibility).toHaveBeenCalledTimes(1);
  fireEvent.click(consent());
  const launch = screen.getByRole('button', { name: 'Запустить проверку' });
  expect(launch).toBeEnabled();

  const pending = deferred<Response>();
  server.eligibility.mockImplementationOnce(() => pending.promise);
  const retry = screen.getByRole('button', { name: 'Проверить доступность снова' });
  retry.focus();
  fireEvent.click(retry);
  await tick(150);
  expect(server.eligibility).toHaveBeenCalledTimes(2);
  expect(retry).toHaveAttribute('aria-disabled', 'true');
  expect(retry).not.toHaveAttribute('disabled');
  expect(retry).toHaveFocus();
  expect(consent()).not.toBeChecked();
  expect(launch).toBeDisabled();

  fireEvent.click(retry);
  await tick(150);
  expect(server.eligibility).toHaveBeenCalledTimes(2);

  await act(async () => pending.resolve(eligibleResponse(target))); await tick();
  expect(retry).not.toHaveAttribute('aria-disabled');
  expect(retry).toBeEnabled();
  expect(retry).toHaveFocus();
  expect(launch).toBeDisabled();
  expect(server.posts).toHaveLength(0);
});
