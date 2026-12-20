import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScanReportOverview } from '@/pages/scans/detail/ScanReportOverview/ScanReportOverview';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import type { ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';

const finding: VulnFinding = {
  findingId: 'friendly-synthetic-finding',
  cveId: 'CVE-2026-1000',
  ecosystem: 'apk',
  packageName: 'synthetic-library',
  installedVersion: '1.0',
  fixedVersion: '2.0',
  severity: 'HIGH',
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function visibleText(element: HTMLElement) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const values: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;

    if (!parent || parent.closest('[hidden]')) {
      continue;
    }

    const collapsed = parent.closest('details:not([open])');

    if (collapsed && !parent.closest('summary')) {
      continue;
    }

    values.push(node.textContent ?? '');
  }

  return values.join(' ');
}

describe('friendly report: actionable before technical disclosure', () => {
  it('shows the reported version and severity once before the technical disclosure', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        throw new Error('Unexpected network in friendly report test');
      }),
    );
    const { container } = render(
      <ul>
        <VulnAdvisoryCard finding={finding} />
      </ul>,
    );
    const row = container.querySelector('li')!;
    const text = visibleText(row);
    expect(text).toContain(finding.packageName);
    expect(text).toContain(finding.cveId);
    expect(text).toContain('Высокая оценка');
    expect(text).toContain('Версия в сборке');
    expect(text).toContain('Версия с исправлением по данным сканера');
    expect(within(row).getAllByText(finding.fixedVersion!, { selector: 'dd' })).toHaveLength(1);
    expect(text).not.toContain(finding.findingId);
    expect(row.querySelectorAll('details[open]')).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('missing source/fix cannot become a made-up assured fix or safety claim', () => {
    const { container } = render(
      <ul>
        <VulnAdvisoryCard finding={{ ...finding, fixedVersion: null, severity: 'UNKNOWN' }} />
      </ul>,
    );
    const text = visibleText(container.querySelector('li')!);
    expect(text).toMatch(/неизвест|не указан|не предостав|не подтвержд|недостаточно|источник не указал/i);
    expect(text).not.toMatch(/образ безопасен|угроз нет|гарантированно устран|обновите до 2\.0/i);
  });
});

const published: ScanStatus = {
  scanId: 'synthetic-friendly-overview',
  state: 'completed',
  percent: null,
  checks: ['secret', 'sbom', 'vuln'],
  perCheck: {
    secret: { check: 'secret', coverage: 'image', outcome: 'checked', findingCount: 2 },
    sbom: { check: 'sbom', coverage: 'image', outcome: 'checked', componentCount: 500 },
    vuln: {
      check: 'vuln',
      coverage: 'image',
      outcome: 'checked',
      findingCount: 41,
      os: { outcome: 'checked' },
      node: { outcome: 'checked' },
    },
  },
};
function countCell(label: string) {
  return screen.getByText(label, { selector: 'dt', exact: true }).parentElement!;
}

function mountOverview(status: ScanStatus = published) {
  const onShowFindings = vi.fn(),
    onShowCoverage = vi.fn();

  return {
    ...render(
      <ScanReportOverview status={status} onShowFindings={onShowFindings} onShowCoverage={onShowCoverage} />,
    ),
    onShowFindings,
    onShowCoverage,
  };
}

describe('friendly whole-report overview: published evidence, not loaded-page counts', () => {
  it('explains unavailable checks without repeating technical codes in the overview', () => {
    mountOverview({
      ...published,
      state: 'partial',
      checks: ['vuln', 'sbom'],
      perCheck: {
        vuln: { check: 'vuln', coverage: 'image', outcome: 'unsupported', reason: 'OS_UNKNOWN' },
        sbom: { check: 'sbom', coverage: 'image', outcome: 'unsupported', reason: 'SBOM_INVENTORY_UNKNOWN' },
      },
    });
    expect(countCell('Уязвимости пакетов')).toHaveTextContent('Операционная система не определена');
    expect(countCell('Состав образа')).toHaveTextContent(/Не поддерживается · /);
    expect(document.body).not.toHaveTextContent(/OS_UNKNOWN|SBOM_INVENTORY_UNKNOWN/);
  });

  it('shows exact published whole-report totals and fact-bound priority actions without raw identity', () => {
    mountOverview();
    expect(countCell('Уязвимости пакетов')).toHaveTextContent('41 находка');
    expect(countCell('Возможные секреты')).toHaveTextContent('2 находки');
    expect(countCell('Состав образа')).toHaveTextContent('500 пакетов');
    expect(countCell('Настройки образа')).toHaveTextContent('Не запрашивалось');
    expect(screen.getByText('Завершены выбранные проверки. Остальные не запрашивались.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Что осталось непроверенным' })).not.toBeInTheDocument();
    const actions = screen.getByRole('region', { name: 'Что требует внимания' });
    const items = within(actions).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole('link', { name: 'Посмотреть возможные секреты' })).toBeVisible();
    expect(within(items[1]).getByRole('link', { name: 'Открыть пакеты и исправления' })).toBeVisible();
    expect(items.every((item) => item.children.length === 1)).toBe(true);
    expect(actions).not.toHaveTextContent('срочно');
    expect(document.body).not.toHaveTextContent(published.scanId);
  });

  it('action links route to the exact source category and coverage callback, not unrelated raw sections', () => {
    const { onShowFindings, onShowCoverage, rerender } = mountOverview();
    fireEvent.click(screen.getByRole('link', { name: 'Посмотреть возможные секреты' }));
    expect(onShowFindings).toHaveBeenLastCalledWith('secret');
    expect(screen.getByRole('link', { name: 'Посмотреть возможные секреты' })).toHaveAttribute(
      'href',
      '#scan-report-secrets',
    );
    fireEvent.click(screen.getByRole('link', { name: 'Открыть пакеты и исправления' }));
    expect(onShowFindings).toHaveBeenLastCalledWith('vuln');
    expect(screen.getByRole('link', { name: 'Открыть пакеты и исправления' })).toHaveAttribute(
      'href',
      '#scan-report-vulnerabilities',
    );
    const partial: ScanStatus = {
      ...published,
      state: 'partial',
      perCheck: { ...published.perCheck, sbom: null },
    };
    rerender(
      <ScanReportOverview status={partial} onShowFindings={onShowFindings} onShowCoverage={onShowCoverage} />,
    );
    const coverageLink = screen.getByRole('link', { name: 'Что осталось непроверенным' });
    expect(
      screen.getAllByRole('link').filter((link) => link.getAttribute('href') === '#scan-a1-coverage'),
    ).toEqual([coverageLink]);
    fireEvent.click(coverageLink);
    expect(onShowCoverage).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Итоги проверки' })).toBeVisible();
  });

  it.each(['failed', 'unsupported', 'skipped', 'not_authorized'] as const)(
    '%s legacy zero cannot become zero confirmed findings or invented priority work',
    (outcome) => {
      mountOverview({
        ...published,
        state: 'partial',
        checks: ['vuln'],
        perCheck: {
          vuln: { check: 'vuln', coverage: 'image', outcome, findingCount: 0 },
        },
      });
      expect(countCell('Уязвимости пакетов')).not.toHaveTextContent('0 находок');
      expect(countCell('Возможные секреты')).toHaveTextContent('Не запрашивалось');
      expect(screen.queryByRole('link', { name: 'Открыть пакеты и исправления' })).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Итоги проверки' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'Что осталось непроверенным' })).toBeVisible();
    },
  );

  it('checked without a published count remains unknown; checked zero is explicit and never means whole-application safety', () => {
    const { rerender } = mountOverview({
      ...published,
      checks: ['secret'],
      perCheck: {
        secret: { check: 'secret', coverage: 'image', outcome: 'checked' },
      },
    });
    expect(countCell('Возможные секреты')).toHaveTextContent('Количество неизвестно');
    expect(screen.getByRole('link', { name: 'Что осталось непроверенным' })).toBeVisible();
    rerender(
      <ScanReportOverview
        status={{
          ...published,
          checks: ['secret'],
          perCheck: {
            secret: { check: 'secret', coverage: 'image', outcome: 'checked', findingCount: 0 },
          },
        }}
        onShowFindings={vi.fn()}
        onShowCoverage={vi.fn()}
      />,
    );
    expect(countCell('Возможные секреты')).toHaveTextContent('0 находок');
    expect(countCell('Возможные секреты')).toHaveAttribute('data-result', 'zero');
    expect(screen.queryByRole('link', { name: 'Что осталось непроверенным' })).not.toBeInTheDocument();
  });

  it('active durable outcomes mark completed stages as preparing and pending stages as waiting', () => {
    mountOverview({
      ...published,
      state: 'running',
      checks: ['secret', 'sbom', 'vuln', 'config'],
      perCheck: { secret: null, sbom: null, vuln: null, config: null },
      progress: {
        basis: 'durable-outcomes-v1',
        requestedChecks: ['secret', 'sbom', 'vuln', 'config'],
        outcomes: { secret: 'checked', sbom: 'checked', vuln: null, config: 'checked' },
        resolvedChecks: 3,
        checkedChecks: 3,
      },
    });
    for (const label of ['Возможные секреты', 'Состав образа', 'Настройки образа']) {
      expect(countCell(label)).toHaveTextContent('Отчёт готовится');
      expect(countCell(label)).not.toHaveTextContent('Количество неизвестно');
      expect(countCell(label)).toHaveAttribute('data-result', 'unknown');
    }
    expect(countCell('Уязвимости пакетов')).toHaveTextContent('Ожидаем результат');
    expect(screen.queryByRole('region', { name: 'Что требует внимания' })).not.toBeInTheDocument();
  });
});
