import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import { imageSecretLocalStep, imageVulnerabilityAdvice } from '@/features/scans/report/model/findingAdvice';
import { SecretReport } from '@/features/scans/report/sections/SecretReport/SecretReport';
import { VulnReport } from '@/features/scans/report/sections/VulnReport/VulnReport';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import type { AdvisoryV1 } from '@/shared/api/scans/vulnAdvisory';
import type { ScanStatus, ScanTransport, VulnFinding } from '@/shared/api/scans/scanTransport';
import { ScanFindingsSection } from '@/pages/scans/detail/ScanFindingsSection/ScanFindingsSection';

const provenanceRef = `target-${'a'.repeat(64)}`;
const digest = `sha256:${'b'.repeat(64)}`;
const image = `registry-1.docker.io/library/synthetic@${digest}`;

function finding(overrides: Partial<VulnFinding> = {}): VulnFinding {
  return {
    findingId: `vuln-${'c'.repeat(64)}`,
    cveId: 'CVE-2026-1111',
    ecosystem: 'apk',
    packageName: 'installed-lib',
    installedVersion: '1.2.3-r1',
    fixedVersion: '1.2.4-r1',
    severity: 'HIGH',
    severitySources: ['alpine'],
    provenanceRef,
    ...overrides,
  };
}

function advisory(description: string): AdvisoryV1 {
  return {
    schemaVersion: 1,
    state: 'available',
    assessments: [
      {
        source: 'alpine',
        provenanceRef,
        title: { value: null, state: 'missing', redacted: false },
        description: { value: description, state: 'available', redacted: false },
        language: 'en',
        severity: 'HIGH',
        fixedVersion: '1.2.4-r1',
        cvss: null,
      },
    ],
    references: [],
    conflicts: [],
    conflictState: 'none',
    limitations: [],
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('OCI04 image report follow-ups', () => {
  it('R01 keeps configuration findings out of an active category filter and shows them in all categories', () => {
    const configuration = <div>USER не задан: по умолчанию root</div>;
    const view = render(
      <ScanFindingsSection
        demo={false}
        filter="secret"
        disabled={false}
        onFilterChange={vi.fn()}
        configuration={configuration}
      >
        <div>Возможные ключи и пароли</div>
      </ScanFindingsSection>,
    );
    expect(screen.getByText('Возможные ключи и пароли')).toBeVisible();
    expect(screen.queryByText('USER не задан: по умолчанию root')).not.toBeInTheDocument();
    view.unmount();

    render(
      <ScanFindingsSection
        demo={false}
        filter="all"
        disabled={false}
        onFilterChange={vi.fn()}
        configuration={configuration}
      >
        <div>Возможные ключи и пароли</div>
      </ScanFindingsSection>,
    );
    expect(screen.getByText('USER не задан: по умолчанию root')).toBeVisible();
  });

  it.each([
    {
      name: 'gdal-like citation',
      packageName: 'zlib-like-lib',
      installedVersion: '1.3.2-r1',
      fixedVersion: '1.4-r0',
      description:
        'Improper bounds check vulnerability in OSGeo widgetlib (libs/zlib/contrib/example). This issue affects widgetlib: before 3.11.0.',
    },
    {
      name: 'busybox-extras-openrc-like citation',
      packageName: 'tool-shell',
      installedVersion: '1.37.0-r31',
      fixedVersion: '1.37.0-r32',
      description:
        'Alpine Linux tool-extras-service 1.38.0-r8 starts Tool httpd without an explicit user when SERVICE_OPTS is unset. In the standard boot path the service runs as UID 0.',
    },
    {
      name: 'a citation that happens to name the installed package',
      packageName: 'widgetlib',
      installedVersion: '1.2.0',
      fixedVersion: '1.3.0',
      description: 'This issue affects widgetlib: through 1.3.0.',
    },
  ])(
    'R02/R03 shows a compact non-categorical caveat for $name',
    ({ packageName, installedVersion, fixedVersion, description }) => {
      const row = finding({
        packageName,
        installedVersion,
        fixedVersion,
        advisory: advisory(description),
      });
      const advice = imageVulnerabilityAdvice(row);
      expect(advice.applicability).toBe(
        `Сканер сопоставил ${row.cveId} с установленным пакетом ${packageName} ${installedVersion}. ` +
          'Упомянутые в бюллетене компоненты, версии и запущенные службы в образе не подтверждены этой цитатой. ' +
          'Применимость сценария из бюллетеня к этой сборке проверьте по первоисточнику и составу образа.',
      );
      expect(advice.applicability).not.toMatch(
        /относится к установленному пакету|указан другой пакет|до 3\.11/,
      );

      render(
        <ul>
          <VulnAdvisoryCard finding={row} />
        </ul>,
      );
      const applicability = screen.getByText(advice.applicability!);
      expect(applicability).toBeVisible();
      expect(applicability.closest('.finding-advice-details')?.textContent).toContain('Что сделать');
      expect(screen.getByText('Применимость описания', { selector: 'dt' })).toBeVisible();
      expect(screen.getByText('Описание CVE', { selector: 'dt' })).toBeVisible();
      const actionBlock = screen.getByText('Что сделать', { selector: 'dt' }).closest('div');
      const cveBlock = screen.getByText('Описание CVE', { selector: 'dt' }).closest('div');
      expect(actionBlock).not.toBe(cveBlock);
      expect(cveBlock?.querySelector('blockquote')).not.toBeNull();
      expect(cveBlock).toHaveTextContent(description);
    },
  );

  it('R07 distinguishes per-package finding rows from unique vulnerability IDs', async () => {
    const rows = [
      finding({ findingId: `vuln-${'1'.repeat(64)}`, cveId: 'CVE-2026-1111', packageName: 'alpha' }),
      finding({ findingId: `vuln-${'2'.repeat(64)}`, cveId: 'CVE-2026-1111', packageName: 'beta' }),
      finding({ findingId: `vuln-${'3'.repeat(64)}`, cveId: 'CVE-2026-1111', packageName: 'gamma' }),
      finding({ findingId: `vuln-${'4'.repeat(64)}`, cveId: 'CVE-2026-2222', packageName: 'delta' }),
    ];
    const checkedAt = '2026-01-02T00:00:00.000Z';
    const identifierCounts = { cve: rows.length, debianTemp: 0 };
    const status: ScanStatus = {
      scanId: 'synthetic-counts',
      state: 'completed',
      digest,
      imageReference: image,
      platform: 'linux/amd64',
      checks: ['vuln'],
      identifierCounts,
      perCheck: {
        vuln: {
          check: 'vuln',
          coverage: 'image',
          outcome: 'checked',
          findingCount: rows.length,
          scannerVersion: 'synthetic',
          checkedAt,
        },
      },
    };
    const transport: ScanTransport = {
      ...fixtureScanTransport,
      vuln: vi.fn(async () => ({
        outcome: 'checked' as const,
        coverage: 'image' as const,
        image,
        platform: 'linux/amd64' as const,
        findingCount: rows.length,
        scannerVersion: 'synthetic',
        checkedAt,
        identifierCounts,
        findings: rows,
        nextCursor: null,
      })),
    };
    render(
      <VulnReport
        status={status}
        transport={transport}
        reportKey="synthetic-counts"
        demo={false}
        scope={['synthetic']}
        filter="all"
        onResetFilter={vi.fn()}
      />,
    );
    const region = within(screen.getByRole('region', { name: 'Результаты Уязвимости' }));
    await region.findByText('alpha');
    expect(region.getByText('Весь отчёт: строк с CVE: 4 · уникальных ID: 2.')).toBeVisible();
    expect(region.queryByText('Подробности · данные проверки уязвимостей')).not.toBeInTheDocument();
    fireEvent.click(region.getByRole('button', { name: 'Подробности проверки' }));
    const dialog = screen.getByRole('dialog', { name: 'Проверки уязвимостей' });
    expect(
      within(dialog).getByText(
        /Весь сохранённый отчёт \(до фильтров\) — строк с CVE: 4\. Уникальных ID на странице: 2\./,
      ),
    ).toBeVisible();
    expect(within(dialog).queryByText(/На этой странице — строк с CVE/)).not.toBeInTheDocument();
    expect(screen.queryByText(/4 CVE ID/)).not.toBeInTheDocument();
    expect(region.queryByRole('group')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть подробности' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('R07 keeps finding technical details behind an unobtrusive dialog link', () => {
    const row = finding({
      findingId: `vuln-${'9'.repeat(64)}`,
      packageName: 'zlib',
      installedVersion: '1.3.2-r1',
      fixedVersion: '1.4-r0',
      advisory: advisory('Improper bounds check vulnerability in OSGeo gdal before 3.11.0.'),
    });
    render(
      <ul>
        <VulnAdvisoryCard finding={row} />
      </ul>,
    );
    expect(screen.queryByText('Подробности · описание уязвимости и источники')).not.toBeInTheDocument();
    expect(screen.queryByText('Слой пакета')).not.toBeInTheDocument();
    expect(screen.queryByText(`ID находки: ${row.findingId}`)).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'Подробности находки' });
    expect(trigger).toHaveClass('report-details-link');
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Подробности находки · zlib' });
    expect(within(dialog).getByText(`ID находки: ${row.findingId}`)).toBeVisible();
    expect(within(dialog).getByText('Слой пакета', { selector: 'h4' })).toBeVisible();
    expect(within(dialog).getByText('Не сохранён в этом отчёте.')).toBeVisible();
    expect(
      within(dialog).getByText('Improper bounds check vulnerability in OSGeo gdal before 3.11.0.'),
    ).toBeVisible();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть подробности' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('R08 gives safe local starting points for hidden demo secret locations', async () => {
    render(
      <SecretReport
        status={{ scanId: 'partial-demo', state: 'partial' }}
        transport={fixtureScanTransport}
        reportKey="partial-demo"
        demo
        scope={['demo']}
        filter="all"
        onResetFilter={vi.fn()}
      />,
    );
    const secretSection = await screen.findByRole('region', { name: 'Возможные секреты' });
    const region = within(secretSection);
    expect(await region.findByText('SECRET_DETECTED', { selector: 'code' })).toBeVisible();
    const guidance = secretSection.querySelector('.report-v2__secret-guidance');
    expect(guidance).toHaveTextContent(/^Возможный секрет\. Проверьте исходники и Dockerfile\.$/);
    expect(secretSection.textContent?.match(/исходники и Dockerfile/g)).toHaveLength(1);
    expect(secretSection).not.toHaveTextContent('распакованные слои образа');
    expect(secretSection.querySelectorAll('.report-v2__secret-local')).toHaveLength(0);
    expect(region.getByText(/Путь к файлу не сохраняется в отчёте/)).toBeVisible();
    expect(imageSecretLocalStep).toContain('Значение не копируйте');
    expect(region.queryByText(/redacted:demo-1/)).not.toBeInTheDocument();
  });
});
