import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanSummaryPanel } from '@/features/report-summary';
import { ReportRemediation } from '@/features/report-sources/ui/ReportRemediation/ReportRemediation';

import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_MODEL,
  moduleApiDisclosureSchema,
} from '@/shared/api/scans/llmPublicContract';
import type { SummaryReply } from '@/shared/api/scans/llmSummaryClient';
import { publicSafeFinding } from '@/shared/api/scans/llmFindingContract';
import { json, source, sourceTransport, status } from './llmChatFixtures';
import { lifetimeContext, lifetimeReply, lifetimeUsage } from './lifetimeBudgetFixtures';
import { findErrorToast, mountAiToasts } from './aiToasts';

const disclosure = moduleApiDisclosureSchema.options[1].parse({
  ...lifetimeContext.disclosure,
  provider: 'ModuleAPI',
  model: MODULEAPI_MODEL,
  costBasis: MODULEAPI_COST_BASIS,
  retention: 'unknown',
  tariffVerified: false,
});
const context = { ...lifetimeContext, disclosure };

function api(
  options: {
    saved?: SummaryReply;
    generated?: SummaryReply;
    failure?: boolean;
    contextResponse?: Promise<Response>;
  } = {},
) {
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);

    if (path.endsWith('/context')) {
      return options.contextResponse ?? json(context);
    }

    if (path.endsWith('/usage')) {
      return json(lifetimeUsage());
    }

    if (path.endsWith('/summary') && init?.method === 'GET') {
      return options.saved ? json(options.saved) : json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
    }

    if (path.endsWith('/summary') && init?.method === 'POST') {
      return options.failure
        ? json({ errorCode: 'LLM_HISTORY_CONFLICT' }, 409)
        : json(options.generated ?? lifetimeReply);
    }

    throw new Error('Unexpected synthetic route');
  });
  vi.stubGlobal('fetch', fetcher);

  return { fetcher, posts: () => fetcher.mock.calls.filter(([, init]) => init?.method === 'POST') };
}

const mount = () =>
  render(<ScanSummaryPanel status={status} transport={sourceTransport()} onNavigateSource={() => true} />);
const panel = () => screen.getByRole('region', { name: 'Объяснение ИИ' });
const queryContents = () => screen.queryByRole('navigation', { name: 'Содержание' });
function grant() {
  saveReportPreferences({
    language: 'original',
    autoSummary: true,
    moduleApiSummaryConsent: { version: 1, policyVersion: context.policyVersion!, disclosure },
  });
}

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('summary-presentation-owner', new QueryClient(), true);
  saveReportPreferences({ language: 'original', autoSummary: false });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['secret', 'vuln'] as const)(
  'keeps %s source facts compact, with the source-card heading only in the summary',
  (category) => {
    const finding =
      category === 'secret'
        ? source.finding
        : publicSafeFinding.parse({
            check: 'vuln',
            findingId: `vuln-${'a'.repeat(64)}`,
            cveId: 'CVE-2026-1234',
            identifierKind: 'cve',
            severity: 'HIGH',
            ecosystem: 'deb',
            severitySources: ['debian'],
            provenanceRef: `target-${'b'.repeat(64)}`,
            packageName: 'libssl3',
            installedVersion: '3.0.1-1',
            fixedVersion: '3.0.2-1',
            fixedVersionReported: true,
            advisoryState: 'available',
            conflictState: 'none',
            conflicts: [],
            limitations: [],
            assessments: [{ source: 'nvd', severity: 'HIGH', fixedVersionReported: true, cvss: null }],
          });
    const props = {
      source: { findingId: finding.findingId, check: finding.check, label: 'Source · HIGH', finding },
      onNavigate: () => true,
    };
    const view = render(<ReportRemediation {...props} />);
    const card = view.container.querySelector('.report-remediation')!;
    const originalMarkup = card.outerHTML;
    expect(card.firstElementChild).toBe(card.querySelector(':scope > strong'));
    expect(card.querySelector(':scope > .report-remediation__navigation a')).not.toBeNull();
    expect(card.querySelector('.report-remediation__heading, .report-remediation__eyebrow')).toBeNull();
    expect(card).not.toHaveTextContent('Источник отчёта · не текст ИИ');
    expect([...card.querySelectorAll('p')].every((paragraph) => !paragraph.hasAttribute('class'))).toBe(true);

    view.rerender(<ReportRemediation {...props} presentation="summary" />);
    const richCard = view.container.querySelector<HTMLElement>('.report-remediation')!;
    expect(richCard.querySelector(':scope > .report-remediation__heading > strong')).not.toBeNull();
    expect(richCard.querySelector('.report-remediation__eyebrow')).toHaveTextContent(
      'Источник отчёта · не текст ИИ',
    );
    expect(richCard.querySelector('.report-remediation__navigation a')).not.toBeNull();

    if (category === 'vuln') {
      expect(richCard).toHaveTextContent('Исправление по данным сканера');
      expect(within(richCard).getByText('3.0.2-1', { selector: 'code' })).toBeVisible();
      expect(richCard).not.toHaveTextContent(/Это точные поля|Что сделать|Подходящий тег/);
    }

    view.rerender(<ReportRemediation {...props} />);
    expect(view.container.querySelector('.report-remediation')!.outerHTML).toBe(originalMarkup);
  },
);

it('scopes new source visuals to summary while retaining the shared 44px navigation target', () => {
  const css = readFileSync('src/features/report-sources/ui/ReportRemediation/ReportRemediation.css', 'utf8');
  expect(css).not.toMatch(/(?:^|\n)\.report-remediation(?:__heading|__eyebrow)\s*\{/);
  expect(css).toContain('.scan-summary-panel .report-remediation__heading');
  expect(css).toMatch(
    /(?:^|\n)\.report-remediation__navigation a\s*\{[^}]*display: inline-flex;[^}]*min-height: 44px;/,
  );
});

it('shows paid opt-in and keeps the full terms in an informational dialog', async () => {
  const requests = api();
  mount();
  const enable = await screen.findByRole('button', { name: 'Включить авторазбор ModuleAPI' });
  await waitFor(() => expect(enable).toBeEnabled());
  expect(panel()).toHaveAttribute('data-state', 'empty');
  expect(screen.getByRole('status')).toHaveTextContent('Сохранённого ИИ-разбора пока нет.');
  expect(screen.queryByRole('button', { name: 'Проверить сохранённый разбор' })).not.toBeInTheDocument();
  expect(queryContents()).not.toBeInTheDocument();
  const trigger = screen.getByRole('button', { name: 'Условия запроса' });
  const dialogName = 'Условия платного запроса · ModuleAPI';
  expect(screen.queryByRole('dialog', { name: dialogName })).not.toBeInTheDocument();
  expect(enable).toHaveAccessibleDescription(/Платный запрос в ModuleAPI/);
  fireEvent.click(trigger);
  const terms = screen.getByRole('dialog', { name: dialogName });
  expect(within(terms).getByText(/Передаются очищенные находки/)).toBeVisible();
  expect(within(terms).getByText(/Условия хранения и обучения неизвестны/)).toBeVisible();
  expect(terms).toHaveTextContent(
    'До двух запросов на разбор: второй возможен только при неверном JSON в ответе.',
  );
  expect(terms).toHaveTextContent('Браузер не повторяет отправку автоматически');
  expect(within(terms).getByRole('link', { name: 'Полные правила сервиса' })).toHaveAttribute(
    'href',
    '/agreement',
  );
  fireEvent.click(within(terms).getByRole('button', { name: 'Закрыть' }));
  expect(screen.getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toBeVisible();
  expect(enable).toHaveAccessibleDescription(/Авторазбор применяется и к новым проверкам/);
  expect(enable).toHaveClass('scan-button--primary');
  expect(panel()).not.toHaveTextContent('не заключение о безопасности');
  expect(requests.posts()).toHaveLength(0);
});

it('shows only real pending state with no numeric progress or spinner, and preserves cancel', async () => {
  let resolve!: (value: Response) => void;
  const requests = api({
    contextResponse: new Promise((done) => {
      resolve = done;
    }),
  });
  mount();
  expect(panel()).toHaveAttribute('data-state', 'loading');
  expect(queryContents()).not.toBeInTheDocument();
  expect(panel()).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('Проверяем доступность разбора');
  const progress = screen.getByRole('progressbar', { name: 'Подготовка ИИ-отчёта' });
  expect(progress).not.toHaveAttribute('value');
  expect(progress).not.toHaveAttribute('aria-valuenow');
  expect(panel().querySelector('.scan-summary-progress__spinner')).toBeNull();
  expect(panel().querySelector('.scan-summary-progress__indicator')).toBeNull();
  expect(panel().querySelector('[data-summary-loading]')).toBeVisible();
  expect(screen.getByRole('status')).toHaveClass('sr-only');
  expect(panel()).not.toHaveTextContent(/\d+\s*%/);
  fireEvent.click(screen.getByRole('button', { name: 'Отменить поиск' }));
  expect(screen.getByRole('status')).toHaveTextContent('Проверка не отправила запрос провайдеру.');
  await act(async () => resolve(json(context)));
  expect(panel()).toHaveAttribute('data-state', 'error');
  expect(panel().querySelector('.scan-summary-progress__indicator')).toBeNull();
  expect(requests.posts()).toHaveLength(0);
});

it.each(['saved', 'generated'] as const)(
  'puts contents first for a %s summary and jumps only to rendered headings without a request',
  async (origin) => {
    const user = userEvent.setup();
    const paragraphs = ['Сверьте исходную находку.', 'Проверьте настройки отчёта.'];
    const reply: SummaryReply = {
      ...lifetimeReply,
      hypotheses: paragraphs.map((text) => ({
        kind: 'hypothesis',
        text,
        citations: [source.finding.findingId],
      })),
    };
    const requests = api(origin === 'saved' ? { saved: reply } : { generated: reply });

    if (origin === 'generated') {
      grant();
    }

    const view = mount();
    const contents = await screen.findByRole('navigation', { name: 'Содержание' });
    await waitFor(() => expect(panel()).toHaveAttribute('aria-busy', 'false'));
    const requestCount = requests.fetcher.mock.calls.length;
    expect(requests.posts()).toHaveLength(origin === 'generated' ? 1 : 0);

    const details = screen.getByText('Прочитать объяснение и проверить его источники').closest('details')!;
    const terms = screen.getByRole('button', { name: 'Условия запроса' });
    expect(contents.previousElementSibling).toHaveClass('scan-summary-panel__header');
    expect(contents.compareDocumentPosition(terms) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(contents.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(details.open).toBe(false);

    const links = within(contents).getAllByRole('link');
    expect(links).toHaveLength(5);
    const targets = links.map((link) => {
      const href = link.getAttribute('href')!;
      expect(href).toMatch(/^#/);
      const target = document.getElementById(href.slice(1))!;
      expect(panel()).toContainElement(target);
      expect(target).toHaveAttribute('tabindex', '-1');

      return target;
    });
    expect(new Set(targets).size).toBe(links.length);
    expect(targets.map(({ tagName }) => tagName)).toEqual(['H4', 'H4', 'H4', 'H5', 'H5']);

    await user.tab();
    expect(links[0]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(targets[0]).toHaveFocus();
    expect(targets[0]).toHaveTextContent('На каких данных построен разбор');
    expect(details.open).toBe(false);

    const secondParagraph = within(contents).getByRole('link', { name: 'К абзацу 2' });
    const paragraphHeading = targets[2];
    const scroll = vi.fn(() => {
      expect(details.open).toBe(true);
      expect(paragraphHeading).toHaveFocus();
    });
    Object.assign(paragraphHeading, { scrollIntoView: scroll });
    secondParagraph.focus();
    await user.keyboard('{Enter}');
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
    expect(paragraphHeading.nextElementSibling).toHaveTextContent(paragraphs[1]);
    expect(paragraphHeading).toBeVisible();

    await user.click(details.querySelector('summary')!);
    expect(details.open).toBe(false);
    await user.click(within(contents).getByRole('link', { name: 'К источникам абзаца 2' }));
    expect(details.open).toBe(true);
    expect(targets[4]).toBeVisible();
    expect(targets[4]).toHaveFocus();
    expect(targets[4]).toHaveTextContent('На чём основан абзац 2 · находок: 1');
    expect(requests.fetcher).toHaveBeenCalledTimes(requestCount);
    expect(view.container.querySelectorAll('.scan-summary-panel__prose')).toHaveLength(paragraphs.length);
  },
);

it('renders recommendation paragraphs as inert text, with distinct exact-source cards and a focusable native disclosure', async () => {
  const text =
    'Сверьте находку. <img src=x onerror="alert(1)"> **Не команда** [ссылка](https://invalid.example)';
  const saved: SummaryReply = {
    ...lifetimeReply,
    hypotheses: [{ kind: 'hypothesis', text, citations: [source.finding.findingId] }],
    scannerFacts: [source.finding],
  };
  const requests = api({ saved });
  mount();
  await screen.findByText('ИИ-разбор готов');
  expect(panel()).toHaveAttribute('data-state', 'result');
  const toggle = screen.getByText('Прочитать объяснение и проверить его источники');
  const details = toggle.closest('details')!;
  expect(details.open).toBe(false);

  const summary = toggle.closest('summary')!;
  summary.focus();
  expect(summary).toHaveFocus();
  // JSDOM does not implement the native summary Enter activation; do not add a duplicate product handler.
  fireEvent.click(summary);
  expect(details.open).toBe(true);
  const sourceLink = screen.getByRole('link', { name: 'Открыть раздел «Возможные секреты»' });
  sourceLink.focus();
  expect(sourceLink).toHaveFocus();
  const prose = panel().querySelector('.scan-summary-panel__prose')!;
  expect(prose.textContent).toBe(text);
  expect(prose).toBeVisible();
  expect(prose.querySelector('img, script, a, strong')).toBeNull();
  const sources = screen.getByLabelText('Источники абзаца 1');
  expect(sources).toHaveTextContent('Источник отчёта · не текст ИИ');
  expect(sources.querySelector('.report-remediation')).toHaveAttribute(
    'data-finding-id',
    source.finding.findingId,
  );
  expect(within(sources).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' })).toHaveAttribute(
    'href',
    '#scan-report-secrets',
  );
  fireEvent.click(summary);
  expect(details.open).toBe(false);
  expect(prose.isConnected).toBe(true);
  expect(sourceLink.isConnected).toBe(true);
  fireEvent.click(summary);
  expect(details.open).toBe(true);
  expect(panel().querySelector('.scan-summary-panel__prose')).toBe(prose);
  expect(within(sources).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' })).toBe(sourceLink);
  expect(requests.posts()).toHaveLength(0);
});

it('places passive diagnostics after the actionable error and does not POST again on expansion or remount', async () => {
  const requests = api({ failure: true });
  grant();
  const view = mount();
  const alert = await findErrorToast();
  expect(queryContents()).not.toBeInTheDocument();
  expect(alert).toHaveTextContent('Разбор не сохранён');
  const toggle = screen.getByText('Технические сведения запроса summary');
  const diagnostics = toggle.closest('details')!;
  expect(diagnostics).toHaveClass('scan-summary-panel__diagnostics');
  expect(diagnostics.open).toBe(false);
  expect(panel()).not.toHaveTextContent('Разбор не сохранён');
  expect(screen.getByRole('button', { name: 'Создать ИИ-разбор' })).toBeEnabled();
  fireEvent.click(toggle);
  expect(within(diagnostics).getByText('Код сервера: LLM_HISTORY_CONFLICT')).toBeVisible();
  expect(requests.posts()).toHaveLength(1);
  view.unmount();
  mount();
  await findErrorToast();
  expect(requests.posts()).toHaveLength(1);
});

it('scopes motion to one pending activity cue and native disclosure, with static reduced-motion fallbacks', () => {
  const css = readFileSync('src/features/report-summary/ui/ScanSummaryPanel/scan-summary-panel.css', 'utf8');

  expect(css).toContain('@media (max-width: 600px)');
  expect(css).toContain('minmax(0, 1fr)');
  expect(css).toContain('overflow-wrap: anywhere');
  expect(css).toContain('min-height: 44px');
  expect(css).toContain(':focus-visible');
  expect(css).toContain('@media (prefers-reduced-motion: no-preference)');
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  const repeatingRules = [...css.matchAll(/([^{}]+)\{([^{}]*\binfinite\b[^{}]*)\}/g)];
  expect(repeatingRules).toHaveLength(1);
  expect(repeatingRules[0][1].replace(/\/\*[\s\S]*?\*\//g, '').trim()).toBe(
    ".scan-summary-panel[data-state='loading'] .scan-summary-progress__indicator",
  );
  expect(repeatingRules[0][2]).toContain('summary-pending-pulse 1800ms ease-in-out infinite');
  const motionStart = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  const reducedStart = css.indexOf('@media (prefers-reduced-motion: reduce)');
  expect(repeatingRules[0].index).toBeGreaterThan(motionStart);
  expect(repeatingRules[0].index).toBeLessThan(reducedStart);
  expect(css.slice(reducedStart)).toMatch(/scan-summary-progress__indicator[^{}]+\{\s*animation: none;/);
  expect(css).toContain(
    '@supports (interpolate-size: allow-keywords) and selector(details::details-content)',
  );
  expect(css).toContain('(transition-behavior: allow-discrete)');
  expect(css).toContain('.scan-summary-panel .scan-summary-explanation::details-content');
  expect(css).toContain('interpolate-size: allow-keywords');
  expect(css).toContain('content-visibility 280ms allow-discrete');
  expect(css).toContain(
    '.scan-summary-panel .scan-summary-explanation[open]:not([data-contents-jump])::details-content',
  );
  expect(css).toContain('.scan-summary-panel__recommendation:first-of-type');
  expect(css).not.toMatch(/backdrop-filter|transition:\s*all\b/);
  expect(css).not.toContain('animation: summary-spin');
});
