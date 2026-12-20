import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { scanStatusQueryKey } from '@/features/scan-status';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import {
  readPendingCreateIntent,
  recordLateCreateReceipt,
  recordLateCreateRefusal,
  rememberPendingCreateIntent,
} from '@/shared/api/scans/pendingCreateIntent';
import { BROWSER_SCANS_PATH as base } from '@/shared/api/scans/scanTransport';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';

const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
const allCheckSets = Array.from({ length: 15 }, (_, mask) =>
  ['secret', 'sbom', 'vuln', 'config'].filter((_, bit) => (mask + 1) & (1 << bit)),
);
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const json = (body: unknown) => new Response(JSON.stringify(body));
const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
  client.clear();
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(repeat?: 'current' | 'other', lateReceipt = false) {
  transitionScanSession('template-owner', client, true);
  const session = scanSession();
  const live: LiveContext = {
    scope: ['live-scans', session.generation, session.subject!],
    transport: createAuthorizedScanTransport({
      subject: session.subject!,
      currentSubject: () => (scanSession().generation === session.generation ? scanSession().subject : null),
    }),
  };

  if (repeat) {
    const scope = repeat === 'current' ? live.scope : ['live-scans', session.generation, 'other-owner'];
    client.setQueryData(scanStatusQueryKey(false, scope, 'previous'), {
      scanId: 'previous',
      state: 'partial',
      imageReference: image,
      checks: ['sbom', 'vuln'],
    });
  }

  if (lateReceipt) {
    rememberPendingCreateIntent(session, { target: image, checks: 'sbom,vuln', key: 'original-key' });
    recordLateCreateReceipt(session, 'original-key', 'previous');
  }

  const state = repeat ? { repeatImageScan: 'previous' } : undefined;

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/scans/new', state }]}>
        <LiveScanContext.Provider value={live}>
          <ScanCreatePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function eligibilityFetcher() {
  return vi.fn(async (path: string, init?: RequestInit) => {
    if (path === `${base}/images/eligibility`) {
      const body = JSON.parse(String(init?.body)) as { imageReference: string };

      return json({
        imageReference: body.imageReference,
        eligible: true,
        eligibility: 'public-hub-profile',
        reason: 'READY',
        allowedCheckSets: allCheckSets,
      });
    }

    throw new Error(`Unexpected ${init?.method ?? 'GET'} ${path}`);
  });
}

it.each(['current', 'other'] as const)(
  'rechecks only the current owner’s pinned report without launching automatically: %s',
  async (owner) => {
    const fetcher = eligibilityFetcher();
    vi.stubGlobal('fetch', fetcher);
    mount(owner);
    await tick(2000);
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();

    if (owner === 'other') {
      expect(screen.getByText(/Параметры отчёта недоступны/)).toBeVisible();
      expect(fetcher).not.toHaveBeenCalled();
      expect(screen.queryByText(image)).toBeNull();

      return;
    }

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [path, init] = fetcher.mock.calls[0];
    expect(path).toBe(`${base}/images/eligibility`);
    expect(JSON.parse(String(init?.body))).toEqual({ imageReference: image, checks: ['sbom', 'vuln'] });
    expect(screen.getByRole('button', { name: 'Запустить проверку' })).toBeEnabled();
    expect(fetcher.mock.calls.some(([path, init]) => path === base && init?.method === 'POST')).toBe(false);
  },
);

it('allows a late refusal to settle only the exact submission, even when a retry shares its key', () => {
  transitionScanSession('template-owner', client, true);
  const session = scanSession();
  const sent = { target: image, checks: 'sbom,vuln', key: 'same' };
  const retry = { ...sent };
  rememberPendingCreateIntent(session, sent);
  rememberPendingCreateIntent(session, retry);
  recordLateCreateRefusal(session, sent, { reason: 'unavailable' });
  expect(readPendingCreateIntent(session)?.refusal).toBeUndefined();
  recordLateCreateRefusal(session, retry, { reason: 'unavailable', priorUnknown: true });
  expect(readPendingCreateIntent(session)?.refusal).toEqual({ reason: 'unavailable', priorUnknown: true });
});

it('separates reopening from launching again after returning to an accepted selection', async () => {
  const ready = eligibilityFetcher();
  const create = vi.fn<(init?: RequestInit) => Promise<Response>>(
    async () => new Response('{}', { status: 400 }),
  );
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) =>
    path === base ? create(init) : ready(path, init),
  );
  mount(undefined, true);
  expect(screen.getByRole('link', { name: 'Открыть отчёт' })).toHaveAttribute('href', '/scans/previous');
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  expect(screen.queryByRole('link', { name: 'Открыть отчёт' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Состав+CVE' }));
  await tick(2000);
  expect(screen.getByRole('link', { name: 'Открыть отчёт' })).toHaveAttribute('href', '/scans/previous');
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Запустить заново' }));
  await tick();
  expect(create).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(create.mock.calls[0][0]?.body))).toEqual({
    imageReference: image,
    checks: ['sbom', 'vuln'],
    scope: 'image',
    idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/i),
  });
});

it('keeps an explicit repeat from a report distinct from reopening its late receipt', async () => {
  const ready = eligibilityFetcher();
  const create = vi.fn<(init?: RequestInit) => Promise<Response>>(
    async () =>
      new Response(JSON.stringify({ scanId: '00000000-0000-4000-8000-000000000003' }), { status: 202 }),
  );
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) =>
    path === base ? create(init) : ready(path, init),
  );
  mount('current', true);
  await tick(2000);
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  expect(create).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(create).toHaveBeenCalledTimes(1);
  const body = JSON.parse(String(create.mock.calls[0][0]?.body));
  expect(body).toMatchObject({
    imageReference: image,
    checks: ['sbom', 'vuln'],
    idempotencyKey: expect.any(String),
  });
  expect(body.idempotencyKey).not.toBe('original-key');
});

it('rechecks eligibility after a check-set change and persists a saved set without launching', async () => {
  const fetcher = eligibilityFetcher();
  vi.stubGlobal('fetch', fetcher);
  const view = mount();
  await tick();

  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), {
    target: { value: image },
  });
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  await tick(1999);
  expect(fetcher).not.toHaveBeenCalled();
  await tick(1);
  expect(fetcher.mock.calls.filter(([path]) => path === `${base}/images/eligibility`)).toHaveLength(1);
  expect(screen.getByText('Образ доступен для выбранных проверок.')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  expect(screen.queryByText('Образ доступен для выбранных проверок.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Проверка доступности…' })).toBeDisabled();
  await tick(2000);
  const eligibilityBodies = fetcher.mock.calls
    .filter(([path]) => path === `${base}/images/eligibility`)
    .map(([, init]) => JSON.parse(String(init?.body)));
  expect(eligibilityBodies.at(-1)).toEqual({
    imageReference: image,
    checks: ['secret', 'sbom', 'vuln', 'config'],
  });
  expect(fetcher.mock.calls.some(([path, init]) => path === base && init?.method === 'POST')).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить как мой' }));
  expect(screen.getByRole('button', { name: 'Набор сохранён' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Удалить' })).toHaveFocus();
  expect(
    JSON.parse(localStorage.getItem(workspacePreferenceStorageKey('check-template', false)) ?? 'null'),
  ).toEqual(['secret', 'sbom', 'vuln', 'config']);

  view.unmount();
  mount();
  await tick();
  const saved = screen.getByRole('button', {
    name: 'Мой: Поиск секретов + Состав пакетов (SBOM) + Уязвимости + Конфигурация образа',
  });
  expect(saved).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(saved);
  expect(screen.getByRole('checkbox', { name: /Возможные секреты/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Состав образа/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Уязвимости/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Настройки/ })).toBeChecked();
  expect(fetcher.mock.calls.some(([path, init]) => path === base && init?.method === 'POST')).toBe(false);
});

it('clears the empty-check error when a template restores the checks', async () => {
  vi.stubGlobal('fetch', eligibilityFetcher());
  mount();
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), {
    target: { value: image },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: /Возможные секреты/ }));
  fireEvent.submit(screen.getByRole('form', { name: 'Параметры скана' }));
  await tick();
  const checks = screen.getByRole('group', { name: '2 Проверки' });
  expect(checks).toHaveAttribute('aria-invalid', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  await tick();
  expect(checks).toHaveAttribute('aria-invalid', 'false');
  expect(screen.queryByText(/Нужна хотя бы одна проверка/)).toBeNull();
});

it('counts down the new eligibility limit after a launch cooldown and a template change', async () => {
  const ready = eligibilityFetcher();
  let limited = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === base && init?.method === 'POST') {
        limited = true;

        return new Response(JSON.stringify({ errorCode: 'SCAN_CAPACITY', retryAfterSeconds: 60 }), {
          status: 429,
          headers: { 'Retry-After': '60' },
        });
      }

      if (limited && path === `${base}/images/eligibility`) {
        return new Response(
          JSON.stringify({
            errorCode: 'IMAGE_SEARCH_RATE_LIMITED',
            limitReason: 'rate',
            retryAfterSeconds: 5,
          }),
          { status: 429, headers: { 'Retry-After': '5' } },
        );
      }

      return ready(path, init);
    }),
  );
  mount();
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), {
    target: { value: image },
  });
  await tick(2000);
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  const launch = screen.getByRole('button', { name: 'Запустить проверку' });
  expect(launch).toBeEnabled();
  fireEvent.click(launch);
  await tick();
  await tick(60_000);
  const status = screen.getByRole('status', { name: 'Ожидание сервера' });
  expect(status).toHaveTextContent(
    'Скан не создан. Достигнут лимит запуска сканов. Можно повторить вручную.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  expect(screen.getByRole('button', { name: 'Проверка доступности…' })).toBeDisabled();
  await tick(2000);
  expect(screen.getByRole('button', { name: 'Повторить проверку доступности' })).toBeDisabled();
  expect(status).toHaveTextContent('Слишком много запросов на проверку доступности.');
  await tick(5000);
  expect(screen.getByRole('button', { name: 'Повторить проверку доступности' })).toBeEnabled();
  expect(status).toHaveTextContent('Можно повторить вручную.');
});

it('keeps the same selection after a Docker Hub refusal and never creates a scan on recheck', async () => {
  const notify = vi.spyOn(toast, 'error');
  const ready = eligibilityFetcher();
  let allowed = false;
  const preflights: unknown[] = [];
  const posts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === `${base}/images/eligibility`) {
        const body = JSON.parse(String(init?.body));
        preflights.push(body);

        if (allowed) {
          return ready(path, init);
        }

        return json({
          imageReference: body.imageReference,
          eligible: false,
          eligibility: 'public-hub-profile',
          reason: 'SCANNER_UNAVAILABLE',
          allowedCheckSets: [],
          failureDetail: { reason: 'REGISTRY_RATE_LIMITED', stage: 'inspection' },
        });
      }

      if (path === base) {
        posts.push(JSON.parse(String(init?.body)));

        return new Response(JSON.stringify({ errorCode: 'SCAN_CAPACITY', retryAfterSeconds: 4 }), {
          status: 429,
          headers: { 'Retry-After': '4' },
        });
      }

      throw new Error(`Unexpected request: ${path}`);
    }),
  );
  mount();
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), {
    target: { value: image },
  });
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  await tick(2000);
  expect(notify).toHaveBeenCalledWith(
    'Docker Hub временно ограничил запросы. Время восстановления неизвестно.',
    expect.any(Object),
  );
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText(/Повтор через/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Найти активный запуск' })).toBeNull();
  await tick(60_000);
  fireEvent.focus(window);
  await tick(2000);
  expect(preflights).toEqual([{ imageReference: image, checks: ['secret'] }]);
  expect(posts).toHaveLength(0);

  allowed = true;
  fireEvent.click(screen.getByRole('button', { name: 'Повторить проверку доступности' }));
  await tick();
  expect(preflights).toHaveLength(2);
  expect(posts).toHaveLength(0);
  const launch = screen.getByRole('button', { name: 'Запустить проверку' });
  expect(launch).toBeEnabled();
  fireEvent.click(launch);
  await tick();
  expect(preflights).toHaveLength(2);
  expect(posts).toEqual([
    { imageReference: image, checks: ['secret'], scope: 'image', idempotencyKey: expect.any(String) },
  ]);
  expect(screen.getByRole('status', { name: 'Ожидание сервера' })).toHaveTextContent(
    'Скан не создан. Достигнут лимит запуска сканов.',
  );
  expect(screen.getByText('Повтор через 4 с.')).toBeVisible();
  await tick(4000);
  expect(posts).toHaveLength(1);
});

it('selects an example after a Docker Hub refusal without making another automatic availability request', async () => {
  const requests: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path !== `${base}/images/eligibility`) {
        throw new Error(`Unexpected request: ${path}`);
      }

      const body = JSON.parse(String(init?.body));
      requests.push(body.imageReference);

      return json({
        imageReference: body.imageReference,
        eligible: false,
        eligibility: 'public-hub-profile',
        reason: 'SCANNER_UNAVAILABLE',
        allowedCheckSets: [],
        failureDetail: { reason: 'REGISTRY_RATE_LIMITED', stage: 'inspection' },
      });
    }),
  );
  mount();
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), {
    target: { value: image },
  });
  await tick(2000);
  fireEvent.click(screen.getByText('Тестовые образы', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('button', { name: 'nginx 1.24-alpine' }));
  await tick(2000);
  expect(requests).toEqual([image]);
  expect(screen.getByRole('button', { name: 'Повторить проверку доступности' })).toHaveAccessibleDescription(
    /Docker Hub ограничил предыдущую попытку\./,
  );
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить проверку доступности' }));
  await tick();
  expect(requests).toEqual([image, 'registry-1.docker.io/library/nginx:1.24-alpine']);
});

it.each([
  {
    status: 503,
    payload: { errorCode: 'SCANNER_UNAVAILABLE' },
    message: 'Скан не создан. Сканер недоступен.',
  },
  {
    status: 429,
    payload: {},
    message: 'Скан не создан. Сервис ограничил запросы на запуск. Сервер не указал срок.',
  },
])(
  'restores the selected target and checks after an explicit HTTP $status refusal, without consent or a request',
  async ({ status, payload, message }) => {
    const notify = vi.spyOn(toast, 'error');
    const ready = eligibilityFetcher();
    const create = vi.fn(async () => new Response(JSON.stringify(payload), { status }));
    vi.stubGlobal('fetch', async (path: string, init?: RequestInit) =>
      path === base ? create() : ready(path, init),
    );
    const view = mount();
    fireEvent.click(screen.getByText('Указать адрес вручную'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), {
      target: { value: image },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Состав+CVE' }));
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    await tick(200);
    await tick(1800);
    fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
    await tick();
    expect(create).toHaveBeenCalledTimes(1);

    if (status === 503) {
      expect(notify).toHaveBeenCalledWith(expect.stringContaining(message), expect.any(Object));
    } else {
      expect(screen.getByText(message)).toBeVisible();
    }

    if (status === 429) {
      expect(screen.getByText(/Пауза перед ручной попыткой: 60 с\./)).toBeVisible();
    }

    view.unmount();
    mount();
    await tick(200);
    expect(screen.getByText(/Восстановлены адрес и набор проверок после отказа в запуске/)).toBeVisible();
    expect(screen.getByText(`Выбранный адрес: ${image}`)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Состав+CVE' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    expect(ready).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
  },
);

it('ignores a malformed saved set instead of blocking the checks', async () => {
  localStorage.setItem(
    'oci-vision:v1:user:template-owner:check-template',
    JSON.stringify(['secret', 'secret', 'config']),
  );
  vi.stubGlobal('fetch', eligibilityFetcher());
  mount();
  await tick();

  expect(screen.queryByRole('button', { name: /^Мой/ })).toBeNull();
  expect(screen.getByRole('checkbox', { name: /Возможные секреты/ })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Сохранить как мой' })).toBeEnabled();
});

it('does not confirm a saved template when browser storage is full and retries after recovery', async () => {
  const templateKey = workspacePreferenceStorageKey('check-template', false, 'template-owner');
  localStorage.setItem(templateKey, JSON.stringify(['sbom', 'vuln']));
  vi.stubGlobal('fetch', eligibilityFetcher());
  const originalSetItem = Storage.prototype.setItem;
  let blocked = true;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (blocked && key === templateKey) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }

    return originalSetItem.call(this, key, value);
  });

  mount();
  await tick();
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  await tick(150);
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить как мой' }));
  fireEvent.click(screen.getByRole('button', { name: 'Заменить набор' }));

  const checks = screen.getByRole('group', { name: '2 Проверки' });
  const warning = within(checks).getByRole('alert');
  expect(warning).toHaveTextContent('Не удалось сохранить набор в браузере.');
  expect(warning).not.toHaveTextContent('до перезагрузки');
  expect(screen.queryByRole('button', { name: 'Набор сохранён' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Не сохранено' })).toBeDisabled();
  expect(
    screen.getByRole('button', {
      name: 'Мой: Поиск секретов + Состав пакетов (SBOM) + Уязвимости + Конфигурация образа',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(JSON.parse(localStorage.getItem(templateKey) ?? 'null')).toEqual(['sbom', 'vuln']);

  blocked = false;
  fireEvent.click(within(checks).getByRole('button', { name: 'Повторить сохранение' }));
  expect(within(checks).queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button', { name: 'Набор сохранён' })).toBeDisabled();
  expect(JSON.parse(localStorage.getItem(templateKey) ?? 'null')).toEqual([
    'secret',
    'sbom',
    'vuln',
    'config',
  ]);
});

it('keeps the template removal warning until deleting the saved set is persisted', async () => {
  const templateKey = workspacePreferenceStorageKey('check-template', false, 'template-owner');
  localStorage.setItem(templateKey, JSON.stringify(['sbom', 'vuln']));
  vi.stubGlobal('fetch', eligibilityFetcher());
  const originalSetItem = Storage.prototype.setItem;
  let blocked = true;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (blocked && key === templateKey) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }

    return originalSetItem.call(this, key, value);
  });

  mount();
  await tick();
  expect(screen.getByRole('button', { name: /^Мой:/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить набор' }));
  await tick();
  expect(screen.getByRole('button', { name: 'Сохранить как мой' })).toHaveFocus();

  expect(screen.queryByRole('button', { name: /^Мой:/ })).toBeNull();
  const checks = screen.getByRole('group', { name: '2 Проверки' });
  expect(within(checks).getByRole('alert')).toHaveTextContent('Не удалось сохранить набор в браузере.');
  expect(JSON.parse(localStorage.getItem(templateKey) ?? 'null')).toEqual(['sbom', 'vuln']);

  blocked = false;
  fireEvent.click(within(checks).getByRole('button', { name: 'Повторить сохранение' }));
  expect(within(checks).queryByRole('alert')).toBeNull();
  expect(localStorage.getItem(templateKey)).toBe('null');
});
