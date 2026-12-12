import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { BROWSER_SCANS_PATH as base } from '@/shared/api/scans/scanTransport';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';

const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
const allCheckSets = Array.from({ length: 15 }, (_, mask) =>
  ['secret', 'sbom', 'vuln', 'config'].filter((_, bit) => (mask + 1) & (1 << bit)));
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const json = (body: unknown) => new Response(JSON.stringify(body));
const tick = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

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

function mount() {
  transitionScanSession('template-owner', client, true);
  const session = scanSession();
  const live: LiveContext = {
    scope: ['live-scans', session.generation, session.subject!],
    transport: createAuthorizedScanTransport({
      subject: session.subject!,
      currentSubject: () => scanSession().generation === session.generation ? scanSession().subject : null,
    }),
  };
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/scans/new']}>
    <LiveScanContext.Provider value={live}><ScanCreatePage /></LiveScanContext.Provider>
  </MemoryRouter></QueryClientProvider>);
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

it('clears consent, rechecks eligibility and persists a saved set without launching', async () => {
  const fetcher = eligibilityFetcher();
  vi.stubGlobal('fetch', fetcher);
  const view = mount();
  await tick();

  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), { target: { value: image } });
  await tick(150);
  const consent = screen.getByRole('checkbox', { name: 'Подтверждаю выбранный образ и проверки' });
  fireEvent.click(consent);
  expect(consent).toBeChecked();
  expect(fetcher.mock.calls.filter(([path]) => path === `${base}/images/eligibility`)).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  expect(consent).not.toBeChecked();
  await tick(150);
  const eligibilityBodies = fetcher.mock.calls
    .filter(([path]) => path === `${base}/images/eligibility`)
    .map(([, init]) => JSON.parse(String(init?.body)));
  expect(eligibilityBodies.at(-1)).toEqual({ imageReference: image, checks: ['secret', 'sbom', 'vuln', 'config'] });
  expect(fetcher.mock.calls.some(([path, init]) => path === base && init?.method === 'POST')).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить как мой' }));
  expect(screen.getByRole('button', { name: 'Набор сохранён' })).toBeDisabled();
  expect(JSON.parse(localStorage.getItem(workspacePreferenceStorageKey('check-template', false)) ?? 'null'))
    .toEqual(['secret', 'sbom', 'vuln', 'config']);

  view.unmount();
  mount();
  await tick();
  const saved = screen.getByRole('button', { name: 'Мой: Поиск секретов + Состав пакетов (SBOM) + Уязвимости + Конфигурация образа' });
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
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), { target: { value: image } });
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
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (path === base && init?.method === 'POST') {
      limited = true;
      return new Response(JSON.stringify({ errorCode: 'SCAN_CAPACITY', retryAfterSeconds: 60 }), {
        status: 429, headers: { 'Retry-After': '60' },
      });
    }
    if (limited && path === `${base}/images/eligibility`) {
      return new Response(JSON.stringify({
        errorCode: 'IMAGE_SEARCH_RATE_LIMITED', limitReason: 'rate', retryAfterSeconds: 5,
      }), { status: 429, headers: { 'Retry-After': '5' } });
    }
    return ready(path, init);
  }));
  mount();
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' }), { target: { value: image } });
  await tick(150);
  const consent = screen.getByRole('checkbox', { name: 'Подтверждаю выбранный образ и проверки' });
  const launch = screen.getByRole('button', { name: 'Запустить проверку' });
  fireEvent.click(consent);
  fireEvent.click(launch);
  await tick();
  await tick(60_000);
  const status = screen.getByRole('status', { name: 'Ожидание сервера' });
  expect(status).toHaveTextContent('Скан не создан. Можно повторить.');
  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  await tick(150);
  fireEvent.click(consent);
  expect(launch).toBeDisabled();
  expect(status).toHaveTextContent('Слишком много запросов.');
  await tick(5000);
  expect(launch).toBeEnabled();
  expect(status).toHaveTextContent('Можно повторить.');
});

it('ignores a malformed saved set instead of blocking the checks', async () => {
  localStorage.setItem('oci-vision:v1:user:template-owner:check-template', JSON.stringify(['secret', 'secret', 'config']));
  vi.stubGlobal('fetch', eligibilityFetcher());
  mount();
  await tick();

  expect(screen.queryByRole('button', { name: /^Мой/ })).toBeNull();
  expect(screen.getByRole('checkbox', { name: /Возможные секреты/ })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Сохранить как мой' })).toBeEnabled();
});
