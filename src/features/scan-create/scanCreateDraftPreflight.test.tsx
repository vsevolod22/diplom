import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { ScanSourceNavigation } from '@/pages/scans/ScanSourceNavigation/ScanSourceNavigation';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { BROWSER_SCANS_PATH as base } from '@/shared/api/scans/scanTransport';

const image = 'registry-1.docker.io/library/nginx:alpine';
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
  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
  client.clear();
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function currentLive(): LiveContext {
  const session = scanSession();

  return {
    scope: ['live-scans', session.generation, session.subject!],
    transport: createAuthorizedScanTransport({
      subject: session.subject!,
      currentSubject: () => (scanSession().generation === session.generation ? scanSession().subject : null),
    }),
  };
}

function GitHubRoute() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <>
      <p>GitHub source</p>
      <button onClick={() => navigate(-1)}>Назад в браузере</button>
      <output data-testid="handoff-state">{JSON.stringify(location.state ?? null)}</output>
      <ScanSourceNavigation source="github" />
    </>
  );
}

function renderPage(live: LiveContext, path = '/scans/new') {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <LiveScanContext.Provider value={live}>
          <Routes>
            <Route path="/scans/new" element={<ScanCreatePage />} />
            <Route path="/scans/github" element={<GitHubRoute />} />
            <Route
              path="/scans"
              element={
                <>
                  <p>История</p>
                  <Link to="/scans/new">Новая проверка</Link>
                </>
              }
            />
            <Route
              path="/scans/:scanId"
              element={
                <>
                  <p>Report route</p>
                  <Link to="/scans/new">Новая проверка</Link>
                </>
              }
            />
          </Routes>
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function eligibilityFetcher(returnReference?: string) {
  return vi.fn(async (path: string, init?: RequestInit) => {
    if (path === `${base}/images/eligibility`) {
      const body = JSON.parse(String(init?.body)) as { imageReference: string };

      return json({
        imageReference: returnReference ?? body.imageReference,
        eligible: true,
        eligibility: 'public-hub-profile',
        reason: 'READY',
        allowedCheckSets: allCheckSets,
      });
    }

    throw new Error(`Unexpected ${init?.method ?? 'GET'} ${path}`);
  });
}

function enterManualImage(reference = image) {
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  expect(screen.getByText('Указать адрес вручную').closest('details')).toHaveAttribute('open');
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), {
    target: { value: reference },
  });
}

it('restores the Docker draft only across the Docker-GitHub switch in this tab, without consent', async () => {
  transitionScanSession('draft-owner', client, true);
  const live = currentLive();
  const fetcher = eligibilityFetcher();
  vi.stubGlobal('fetch', fetcher);
  renderPage(live);
  enterManualImage('nginx:alpine');
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toHaveValue('nginx:alpine');
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  // Browser blur on clicking the source switch normalizes the typed short reference.
  fireEvent.blur(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }));
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toHaveValue(image);
  expect(screen.getByText(/Выбрано 4 из 4/)).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Проверка доступности…' })).toBeDisabled();
  await tick(1999);
  expect(fetcher).not.toHaveBeenCalled();
  await tick(1);
  expect(screen.getByText('Образ доступен для выбранных проверок.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Запустить проверку' })).toBeEnabled();
  expect(sessionStorage.length).toBe(0);

  fireEvent.click(screen.getByRole('link', { name: 'Проверить коммит GitHub' }));
  expect(screen.getByText('GitHub source')).toBeVisible();
  expect(screen.getByTestId('handoff-state').textContent).toMatch(
    /^\{"imageScanHandoff":"image-handoff-[a-z0-9]+"\}$/,
  );
  expect(screen.getByTestId('handoff-state').textContent).not.toContain('nginx');
  fireEvent.click(screen.getByRole('link', { name: 'Docker Hub' }));
  await tick(2000);
  expect(screen.getByText(`Выбранный адрес: ${image}`)).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toHaveValue(image);
  expect(screen.getByText('Указать адрес вручную').closest('details')).toHaveAttribute('open');
  expect(screen.getByText(/Выбрано 4 из 4/)).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  expect(fetcher.mock.calls.filter(([path]) => path === `${base}/images/eligibility`)).toHaveLength(2);
  expect(screen.getByText('Образ доступен для выбранных проверок.')).toBeVisible();

  // Leaving to another route ends the transition: the next fresh form starts empty.
  fireEvent.click(screen.getByRole('link', { name: 'К списку' }));
  expect(screen.getByText('История')).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Новая проверка' }));
  await tick(2000);
  expect(screen.queryByText(`Выбранный адрес: ${image}`)).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toHaveValue('');
  expect(screen.getByRole('checkbox', { name: /Возможные секреты/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Состав образа/ })).not.toBeChecked();
  expect(sessionStorage.length).toBe(0);
});

it.each([200, 403])(
  'resolves a new-tab repeat only from an authorized terminal status (%i)',
  async (status) => {
    transitionScanSession('repeat-owner', client, true);
    const live = currentLive();
    const id = '00000000-0000-4000-8000-000000000033';
    const eligible = eligibilityFetcher();
    const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
      if (path !== `${base}/${id}`) {
        return eligible(path, init);
      }

      if (status === 403) {
        return new Response('{}', { status });
      }

      const digest = `sha256:${'a'.repeat(64)}`;

      return json({
        scanId: id,
        state: 'cancelled',
        profile: 'public-hub-amd64-v1',
        digest,
        platform: 'linux/amd64',
        imageReference: `registry-1.docker.io/library/alpine@${digest}`,
        checks: ['sbom', 'vuln'],
        perCheck: { sbom: null, vuln: null },
        result: null,
      });
    });
    vi.stubGlobal('fetch', fetcher);
    renderPage(live, `/scans/new?repeat=${id}&imageReference=bad&checks=secret`);
    expect(screen.queryByRole('form')).toBeNull();
    await tick(20);
    await tick(2100);
    expect(fetcher.mock.calls[0][0]).toBe(`${base}/${id}`);

    if (status === 403) {
      expect(screen.getByText(/Параметры отчёта недоступны/)).toBeVisible();
      expect(fetcher).toHaveBeenCalledTimes(1);

      return;
    }

    expect(eligible).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(eligible.mock.calls[0][1]?.body))).toEqual({
      imageReference: `registry-1.docker.io/library/alpine@sha256:${'a'.repeat(64)}`,
      checks: ['sbom', 'vuln'],
    });
    fireEvent.click(screen.getByRole('link', { name: 'Docker Hub' }));
    expect(screen.getByText(/Из отчёта перенесены/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Состав+CVE' })).toHaveAttribute('aria-pressed', 'true');
    expect(fetcher).toHaveBeenCalledTimes(2);
  },
);

it('restores the address, checks and open manual editor on browser Back from GitHub', async () => {
  transitionScanSession('back-owner', client, true);
  const eligible = eligibilityFetcher();
  vi.stubGlobal('fetch', eligible);
  renderPage(currentLive());
  enterManualImage();
  await tick();
  fireEvent.click(screen.getByRole('checkbox', { name: /Уязвимости/ }));
  fireEvent.click(screen.getByRole('link', { name: 'Проверить коммит GitHub' }));
  fireEvent.click(screen.getByRole('button', { name: 'Назад в браузере' }));
  await tick(2000);
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toHaveValue(image);
  expect(eligible).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(eligible.mock.calls[0][1]?.body))).toEqual({
    imageReference: image,
    checks: ['secret', 'vuln'],
  });
});

it('restores a catalog tag after GitHub and clears that selection when starting another search', async () => {
  transitionScanSession('catalog-owner', client, true);
  const eligible = eligibilityFetcher();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (!path.startsWith(`${base}/images?`)) {
        return eligible(path, init);
      }

      return json({
        items: [],
        nextCursor: null,
        state: 'terminal',
        loaded: 0,
        pages: 1,
        policy: {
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
        },
      });
    }),
  );
  renderPage(currentLive());
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'nginx:alpine' } });
  await tick(350);
  fireEvent.click(screen.getByRole('option', { name: 'library/nginx:alpine' }));
  fireEvent.click(screen.getByRole('link', { name: 'Проверить коммит GitHub' }));
  fireEvent.click(screen.getByRole('link', { name: 'Docker Hub' }));
  await tick(2000);
  expect(screen.getByRole('combobox')).toHaveValue('library/nginx:alpine');
  expect(screen.getByText(`Выбранный адрес: ${image}`)).toBeVisible();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'redis' } });
  expect(screen.queryByText(/Выбранный адрес:/)).toBeNull();
  expect(screen.getByText('Выберите образ на шаге 1.')).toBeVisible();
  expect(screen.queryByText('Образ доступен для выбранных проверок.')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub', hidden: true })).toHaveValue('');
});

it('shows the restored preflight refusal without stale availability', async () => {
  const notify = vi.spyOn(toast, 'error');
  transitionScanSession('refusal-owner', client, true);
  const ok = eligibilityFetcher();
  let eligibilityCalls = 0;
  const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === `${base}/images/eligibility`) {
      eligibilityCalls += 1;

      if (eligibilityCalls === 2) {
        const body = JSON.parse(String(init?.body)) as { imageReference: string };

        return json({
          imageReference: body.imageReference,
          eligible: false,
          eligibility: 'public-hub-profile',
          allowedCheckSets: [],
          reason: 'SCANNER_UNAVAILABLE',
        });
      }
    }

    return ok(path, init);
  });
  vi.stubGlobal('fetch', fetcher);
  renderPage(currentLive());
  enterManualImage('nginx:alpine');
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  fireEvent.blur(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }));
  await tick(2000);
  expect(screen.getByText('Образ доступен для выбранных проверок.')).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Проверить коммит GitHub' }));
  fireEvent.click(screen.getByRole('link', { name: 'Docker Hub' }));
  await tick(2000);
  expect(eligibilityCalls).toBe(2);
  expect(screen.queryByText(/Образ доступен для выбранных проверок/)).toBeNull();
  expect(notify).toHaveBeenCalledWith('Сканер недоступен.', expect.any(Object));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button', { name: 'Повторить проверку доступности' })).toBeEnabled();
  expect(screen.getByText(`Выбранный адрес: ${image}`)).toBeVisible();
  expect(screen.getByText('Указать адрес вручную').closest('details')).toHaveAttribute('open');
});

it('does not restore a draft target after an accepted launch', async () => {
  transitionScanSession('accepted-owner', client, true);
  const fetcher = eligibilityFetcher();
  const create = vi.fn(
    async () =>
      new Response(JSON.stringify({ scanId: '00000000-0000-4000-8000-000000000099' }), { status: 202 }),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string, init?: RequestInit) =>
      path === base && init?.method === 'POST' ? create() : fetcher(path, init),
    ),
  );
  renderPage(currentLive());
  enterManualImage('nginx:alpine');
  fireEvent.click(screen.getByRole('button', { name: 'Использовать адрес' }));
  await tick(2000);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(screen.getByText('Report route')).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Новая проверка' }));
  await tick(2000);
  expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toHaveValue('');
  expect(screen.queryByText(`Выбранный адрес: ${image}`)).toBeNull();
  expect(screen.getByRole('checkbox', { name: /Возможные секреты/ })).toBeChecked();
  expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
});

it('keeps the successful availability result visible and rechecks the same target after a check-set change', async () => {
  transitionScanSession('preflight-owner', client, true);
  vi.stubGlobal('fetch', eligibilityFetcher());
  renderPage(currentLive());
  enterManualImage();
  await tick(2000);
  expect(screen.getByText('Образ доступен для выбранных проверок.')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  expect(screen.queryByText(/Образ доступен для выбранных проверок/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Проверка доступности…' })).toBeDisabled();
  await tick(1999);
  expect(screen.queryByText(/Образ доступен для выбранных проверок/)).toBeNull();
  await tick(1);
  expect(screen.getByText('Образ доступен для выбранных проверок.')).toBeVisible();
});

it('does not show availability when the preflight result belongs to another target', async () => {
  const notify = vi.spyOn(toast, 'error');
  transitionScanSession('mismatch-owner', client, true);
  vi.stubGlobal('fetch', eligibilityFetcher('registry-1.docker.io/library/nginx:latest'));
  renderPage(currentLive());
  enterManualImage();
  await tick(2000);
  expect(screen.queryByText(/Образ доступен для выбранных проверок/)).toBeNull();
  expect(notify).toHaveBeenCalledWith('Не удалось проверить доступность.', expect.any(Object));
});

it('keeps focus on an incomplete digest and does not check an empty check set', async () => {
  transitionScanSession('manual-owner', client, true);
  const fetcher = eligibilityFetcher();
  vi.stubGlobal('fetch', fetcher);
  renderPage(currentLive());
  enterManualImage('sha256:0123');
  fireEvent.click(screen.getByRole('button', { name: 'К подтверждению' }));
  const field = screen.getByLabelText('Адрес образа в Docker Hub');
  expect(field).toHaveFocus();
  expect(field).toHaveAccessibleDescription(/64 шестнадцатеричных/);
  fireEvent.click(screen.getByRole('checkbox', { name: /Возможные секреты/ }));
  fireEvent.change(field, { target: { value: image } });
  await tick(2100);
  expect(fetcher).not.toHaveBeenCalled();
  expect(screen.getAllByText(/хотя бы одну проверку/)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Состав+CVE' }));
  await tick(2100);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).checks).toEqual(['sbom', 'vuln']);
});

it('does not replay a denial on edit; after a failed launch it clears readiness and permits rechecking', async () => {
  transitionScanSession('denial-owner', client, true);
  const notify = vi.spyOn(toast, 'error');
  const ok = eligibilityFetcher();
  const fetcher = vi
    .fn(async (path: string, init?: RequestInit) => {
      if (path === base) {
        return new Response(JSON.stringify({ errorCode: 'SCANNER_UNAVAILABLE' }), { status: 503 });
      }

      return ok(path, init);
    })
    .mockResolvedValueOnce(new Response('{}', { status: 403 }));
  vi.stubGlobal('fetch', fetcher);
  renderPage(currentLive());
  enterManualImage(image);
  await tick(2100);
  expect(notify).toHaveBeenCalledWith('Нет доступа к сканированию.', expect.any(Object));
  expect(screen.getByRole('button', { name: 'Повторить проверку доступности' })).toHaveAccessibleDescription(
    /запрос запуска не отправлен/,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Состав+CVE' }));
  const retry = screen.getByRole('button', { name: 'Повторить проверку доступности' });
  await tick(2100);
  expect(notify).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(retry, { detail: 1, clientX: 120, clientY: 210 });
  await tick();
  fireEvent.click(retry, { detail: 2, clientX: 120, clientY: 210 });
  await tick();
  expect(fetcher).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(screen.queryByText('Образ доступен для выбранных проверок.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Повторить проверку доступности' })).toBeEnabled();
  const input = screen.getByLabelText('Адрес образа в Docker Hub');
  fireEvent.change(input, { target: { value: 'nginx:1.24' } });
  await tick();
  expect(input).toHaveAttribute('aria-invalid', 'false');
});

it('reports a launch 403 as a rejected request and waits for explicit recheck', async () => {
  transitionScanSession('launch-owner', client, true);
  const notify = vi.spyOn(toast, 'error');
  const eligible = eligibilityFetcher();
  const fetcher = vi.fn(async (path: string, init?: RequestInit) =>
    path === base ? new Response('{}', { status: 403 }) : eligible(path, init),
  );
  vi.stubGlobal('fetch', fetcher);
  renderPage(currentLive());
  enterManualImage();
  await tick(2000);
  fireEvent.click(screen.getByRole('button', { name: 'Запустить проверку' }));
  await tick();
  expect(notify).toHaveBeenCalledWith('Запуск отклонён. Нет доступа к сканированию.', expect.any(Object));
  const retry = screen.getByRole('button', { name: 'Повторить проверку доступности' });
  expect(retry).not.toHaveAccessibleDescription(/не отправлен/);
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  await tick(2200);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(retry).toBeEnabled();
});
