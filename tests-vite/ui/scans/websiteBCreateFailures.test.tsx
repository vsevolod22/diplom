import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
const target = 'registry-1.docker.io/library/node:18-alpine';
const detail = { reason: 'RESOURCE_LIMIT', stage: 'archive', resource: 'expanded_bytes' };
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
let client: QueryClient;
afterEach(() => { cleanup(); client?.clear(); transitionScanSession(null,new QueryClient(),true); vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });
it.each(['negative','ready-detail','malformed','fresh-negative'] as const)('B1/B4 strict eligibility failureDetail: %s never permits scan or raw text', async kind => {
  const calls: string[] = []; let eligibilityReads = 0;
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('fetch',vi.fn(async (path: string) => {
    calls.push(path);
    if (path === '/api/v1/auth/me') return json({ id:'website-b-create',email:'synthetic@example.test' });
    if (path.startsWith('/api/v1/browser/runtime/')) return new Response('{}',{status:404});
    if (path.endsWith('/eligibility') && kind === 'fresh-negative' && eligibilityReads++ === 0) return json({ imageReference: target, eligible: true, eligibility: 'public-hub-profile', allowedCheckSets: [['secret']], reason: 'READY' });
    if (path.endsWith('/eligibility')) return json({ imageReference: target, eligible: kind === 'ready-detail',
      eligibility: 'public-hub-profile', allowedCheckSets: [['secret']], reason: kind === 'ready-detail' ? 'READY' : 'SCANNER_UNAVAILABLE',
      failureDetail: kind === 'malformed' ? { ...detail, message:'PRIVATE_UPSTREAM_MARKER' } : detail });
    throw Error('Forbidden unexpected request');
  }));
  client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><MemoryRouter><LiveScanSession><ScanCreatePage /></LiveScanSession></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByRole('heading', { level: 1, name: 'Новая проверка' })).toBeVisible();
  const examples = screen.getByText('Тестовые образы', { selector: 'summary' });
  expect(examples.closest('details')).not.toHaveAttribute('open');
  const preset = screen.getByRole('button', { name: 'Node 18-alpineВыбрать и проверить доступность' });
  expect(preset).not.toBeVisible();
  fireEvent.click(examples);
  expect(preset).toBeVisible();
  fireEvent.click(preset);
  expect(screen.getByRole('checkbox', { name: 'Возможные секретыПоиск ключей и паролей' })).toBeChecked();
  const consent = screen.getByRole('checkbox', {
    name: 'Подтверждаю выбранную цель и область. Отметка не запускает проверку.',
  });
  expect(consent).toHaveAccessibleDescription(`Выбранный образ ${target} Выбранные проверки Поиск секретов`);
  expect(consent).not.toBeChecked();
  if (kind === 'negative') {
    expect(await screen.findByText(/Образ превысил ограничения проверки\./)).toBeVisible();
    expect(screen.getByText(/Образ превысил ограничения проверки\./)).toHaveTextContent('Содержимое образа после распаковки слишком велико.');
    expect(screen.getByText(/Образ превысил ограничения проверки\./)).toHaveTextContent('Выберите меньшую сборку');
  } else if (kind === 'fresh-negative') {
    expect(await screen.findByText('Выбранные проверки доступны. Перед запуском проверим ещё раз.')).toBeVisible();
    const launch = screen.getByRole('button', { name: 'Запустить проверку' });
    expect(launch).toBeDisabled();
    fireEvent.click(consent);
    expect(launch).toBeEnabled();
    fireEvent.click(launch);
    expect(await screen.findByText(/Новый запрос запуска не отправлен/)).toHaveTextContent('Содержимое образа после распаковки слишком велико.');
    expect(eligibilityReads).toBe(2);
    expect(consent).not.toBeChecked();
    expect(launch).toBeDisabled();
    expect(document.body.textContent).not.toContain('PRIVATE_UPSTREAM_MARKER');
    expect(calls.filter(path => path === '/api/v1/browser/scans')).toHaveLength(0);
    return;
  } else expect(await screen.findByText('Не удалось проверить доступность. Повторите проверку вручную.')).toBeVisible();
  fireEvent.click(consent);
  expect(screen.getByRole('button',{name:'Запустить проверку'})).toBeDisabled();
  expect(document.body.textContent).not.toContain('PRIVATE_UPSTREAM_MARKER');
  expect(screen.queryByText('Выбранные проверки доступны. Перед запуском проверим ещё раз.')).toBeNull();
  expect(calls.filter(path => path === '/api/v1/browser/scans')).toHaveLength(0);
});
