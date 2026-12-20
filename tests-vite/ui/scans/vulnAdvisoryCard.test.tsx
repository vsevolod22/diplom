import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AdvisoryTranslationScope } from '@/features/advisory-translation';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import { parseCurrentVuln } from '@/shared/api/scans/scanTransport';
import { parseVulnFindings } from '../../../server/api/src/worker/vuln-findings';
import { ADVISORY_SOURCES } from '../../../server/api/src/worker/vuln-advisory';

const image = `registry-1.docker.io/library/alpine@sha256:${'a'.repeat(64)}`;
const raw = (change: Record<string, unknown> = {}) => ({
  VulnerabilityID: 'CVE-2026-1234',
  PkgName: 'busybox',
  InstalledVersion: '1.2',
  Severity: 'LOW',
  SeveritySource: 'alpine',
  DataSource: { ID: 'alpine' },
  FixedVersion: '1.3',
  VendorSeverity: { alpine: 1, nvd: 4 },
  ...change,
});
function normalized(items = [raw()]) {
  const findings = parseVulnFindings(
    {
      SchemaVersion: 2,
      ArtifactType: 'container_image',
      ArtifactName: image,
      Metadata: {
        RepoDigests: [image],
        ImageConfig: { os: 'linux', architecture: 'amd64' },
        OS: { Family: 'alpine', Name: '3.21.3' },
      },
      Results: [{ Class: 'os-pkgs', Type: 'alpine', Target: 'alpine', Vulnerabilities: items }],
    },
    image,
    'linux/amd64',
  );

  return parseCurrentVuln({
    outcome: 'checked',
    coverage: 'image',
    image,
    platform: 'linux/amd64',
    findingCount: findings.length,
    scannerVersion: '0.69.3',
    checkedAt: '2026-10-07T08:00:00.000Z',
    findings,
    nextCursor: null,
  });
}

afterEach(cleanup);
function openSourceDetails() {
  const trigger = screen.getByRole('button', { name: 'Подробности находки' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: /Подробности находки/ });
  expect(dialog).toBeVisible();

  return dialog;
}

it('B2 same-source assessments keep ordinal, exact title/description/fix association and visible CVE identity', async ({
  onTestFinished,
}) => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected advisory request'));
  onTestFinished(() => {
    fetchMock.mockRestore();
  });
  const first = raw({
    Title: 'First assessment',
    Description: 'First description',
    FixedVersion: '1.3',
    VendorSeverity: undefined,
  });
  const second = raw({
    Title: 'Second assessment',
    Description: 'Second description',
    FixedVersion: '1.9',
    VendorSeverity: undefined,
  });
  const finding = normalized([first, second]).findings[0];
  expect(normalized([second, first]).findings[0]).toEqual(finding);
  render(
    <AdvisoryTranslationScope status={{ scanId: 'synthetic-advisory', state: 'completed' }}>
      <ul>
        <VulnAdvisoryCard finding={finding} />
      </ul>
    </AdvisoryTranslationScope>,
  );
  expect(screen.getByText('CVE-2026-1234', { exact: true })).toBeVisible();
  const dialog = openSourceDetails();
  const rows = screen.getAllByLabelText('Источник alpine');
  const assessments = finding.advisory!.assessments;
  expect(rows).toHaveLength(assessments.length);
  expect(within(dialog).getByText(`Provenance: ${finding.provenanceRef}`)).toBeVisible();
  expect(dialog.textContent!.split(assessments[0].provenanceRef)).toHaveLength(2);
  expect(assessments.filter((item) => item.title.value)).toHaveLength(2);
  const translation = await within(rows[0]).findByRole('region', {
    name: 'Перевод CVE-2026-1234, источник alpine, оценка 1',
  });
  expect(translation).toBeVisible();
  expect(screen.getAllByRole('region', { name: /^Перевод / })).toHaveLength(1);
  assessments.forEach((assessment, index) => {
    const row = within(rows[index]);
    expect(assessment.provenanceRef).toBe(finding.provenanceRef);
    expect(row.getByText('Источник: alpine').closest('p')).toHaveTextContent(/^Источник: alpine$/);
    expect(rows[index]).not.toHaveTextContent(assessment.provenanceRef);

    if (assessment.title.value) {
      expect(row.getByText(assessment.title.value)).toBeVisible();
    }

    if (assessment.description.value) {
      expect(row.getByText(assessment.description.value)).toBeVisible();
    }

    if (assessment.fixedVersion) {
      expect(
        row.getByText((text) => text.endsWith(`Версия исправления: ${assessment.fixedVersion}`)),
      ).toBeVisible();
    }

    for (const other of assessments.filter((item) => item !== assessment)) {
      if (other.title.value) {
        expect(row.queryByText(other.title.value)).toBeNull();
      }

      if (other.description.value) {
        expect(row.queryByText(other.description.value)).toBeNull();
      }
    }
  });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('keeps a different target next to its own source only', () => {
  const finding = normalized().findings[0];
  const distinct = `target-${'b'.repeat(64)}`;
  const advisory = finding.advisory!;
  const assessments = advisory.assessments.map((item) =>
    item.source === 'nvd' ? { ...item, provenanceRef: distinct } : item,
  );
  render(<VulnAdvisoryCard finding={{ ...finding, advisory: { ...advisory, assessments } }} />);
  const dialog = openSourceDetails();
  expect(within(dialog).getByText(`Provenance: ${finding.provenanceRef}`)).toBeVisible();
  expect(within(dialog).getByLabelText('Источник nvd')).toHaveTextContent(`Источник: nvd · ${distinct}`);
  for (const row of within(dialog).getAllByLabelText('Источник alpine')) {
    expect(row).not.toHaveTextContent(distinct);
    expect(within(row).getByText('Источник: alpine').closest('p')).toHaveTextContent(/^Источник: alpine$/);
  }
  expect(dialog.textContent!.split(distinct)).toHaveLength(2);
});

it('B2 distinguishes temporary Debian advisory identity visibly without claiming CVE', () => {
  const finding = { ...normalized().findings[0], cveId: 'TEMP-1234567-ABCDEF' };
  render(<VulnAdvisoryCard finding={finding} />);
  expect(screen.getByText('TEMP-1234567-ABCDEF · Уведомление Debian (не CVE)')).toBeVisible();
});

it.each(['alpine', undefined])(
  'labels the source union separately from the scanner verdict (primary source: %s)',
  (SeveritySource) => {
    const page = normalized([raw({ SeveritySource })]);
    expect(page.findings).toHaveLength(1);
    const finding = page.findings[0];
    expect(finding.severity).toBe('LOW');
    expect(finding.severitySources).toEqual(
      SeveritySource ? ['alpine', 'nvd'] : ['alpine', 'nvd', 'unknown'],
    );
    render(<VulnAdvisoryCard finding={finding} />);
    expect(screen.getByText(/Один из источников считает уязвимость критической/)).toBeVisible();
    openSourceDetails();
    expect(screen.getByText('Низкая оценка', { exact: true })).toBeVisible();
    expect(
      screen.getByText(`Источники оценки: alpine, nvd${SeveritySource ? '' : ', не указан'}.`),
    ).toBeVisible();
    expect(screen.queryByText(/Источник severity: alpine, nvd/)).toBeNull();
    const nvd = screen.getAllByLabelText('Источник nvd');
    expect(nvd.some((row) => within(row).queryByText(/Оценка: CRITICAL/))).toBe(true);
    expect(nvd.some((row) => within(row).queryByText(/Оценка: LOW/))).toBe(false);
    expect(finding.findingId).toBe(
      normalized([raw({ SeveritySource, VendorSeverity: undefined })]).findings[0].findingId,
    );
  },
);

it('marks merged conflicting severity and fix as non-authoritative compatibility representatives without changing IDs', () => {
  const first = raw({ VendorSeverity: undefined });
  const second = raw({
    Severity: 'HIGH',
    SeveritySource: 'nvd',
    DataSource: { ID: 'nvd' },
    FixedVersion: '1.4',
    VendorSeverity: undefined,
  });
  const page = normalized([first, second]);
  expect(page).toEqual(normalized([second, first]));
  expect(page.findings).toHaveLength(1);
  const finding = page.findings[0];
  expect(finding.findingId).toBe(normalized([first]).findings[0].findingId);
  expect(finding.severity).toBe('HIGH');
  expect(finding.fixedVersion).toBe('1.3');
  render(<VulnAdvisoryCard finding={finding} />);
  expect(screen.getByText('Расхождения источников: версия исправления, оценка опасности.')).toBeVisible();
  expect(screen.getByText('1.3', { selector: 'dd' })).toBeVisible();
  openSourceDetails();
  expect(screen.getAllByText(/Версия исправления: 1\.[34]/)).toHaveLength(2);
});

it('shows known conflicts as well as incomplete assessment warning at the real cap of sixteen', () => {
  const vendors = Object.fromEntries(
    ADVISORY_SOURCES.filter((source) => source !== 'unknown').map((source, index) => [
      source,
      (index % 4) + 1,
    ]),
  );
  const page = normalized([raw({ VendorSeverity: vendors })]);
  const finding = page.findings[0];
  expect(page.findings).toHaveLength(1);
  expect(finding.advisory?.assessments).toHaveLength(16);
  expect(finding.advisory?.conflicts).toContain('severity');
  expect(finding.advisory?.conflictState).toBe('unknown');
  expect(finding.advisory?.limitations).toContain('assessment_limit');
  render(<VulnAdvisoryCard finding={finding} />);
  expect(screen.getByText(/Один из источников считает уязвимость критической/)).toBeVisible();
  expect(screen.queryByText('Согласованность источников неизвестна.')).not.toBeInTheDocument();
  expect(screen.queryByText(/Ограничения источника: assessment_limit/)).not.toBeInTheDocument();
  const dialog = openSourceDetails();
  expect(within(dialog).getByText('Согласованность источников неизвестна.')).toBeVisible();
  expect(screen.getByText('Расхождения источников: оценка опасности.')).toBeVisible();
  expect(within(dialog).getByText(/Ограничения источника: assessment_limit/)).toBeVisible();
});

it('renders normalized optional text without Basic payloads or residual nested Markdown', () => {
  const encoded = btoa('synthetic-user:PRIVATE_BASIC_PASSWORD');
  const page = normalized([
    raw({ Title: `Authorization: Basic ${encoded}`, Description: '[[issue](doc)](outer)' }),
  ]);
  expect(page.findings).toHaveLength(1);
  const view = render(<VulnAdvisoryCard finding={page.findings[0]} />);
  expect(view.container.textContent).not.toContain(encoded);
  expect(view.container.textContent).not.toContain('PRIVATE_BASIC_PASSWORD');
  expect(view.container.textContent).not.toContain('[issue](outer)');
  const dialog = openSourceDetails();
  expect(dialog.textContent).not.toContain(encoded);
  expect(dialog.textContent).not.toContain('PRIVATE_BASIC_PASSWORD');
  expect(dialog.textContent).toContain('issue');
  expect(dialog.textContent).toContain('чувствительные данные скрыты');
});

it('distinguishes a missing package version from the absence of a fix', () => {
  const finding = normalized([raw({ FixedVersion: undefined, VendorSeverity: undefined })]).findings[0];
  render(<VulnAdvisoryCard finding={finding} />);
  expect(screen.getByText('Не указана', { selector: 'dd' })).toBeVisible();
  expect(screen.queryByText(/исправления нет/i)).toBeNull();
});

it('does not invent a headline authority for legacy or omitted advisory metadata', () => {
  const original = normalized().findings[0];
  const legacy = { ...original };
  delete legacy.advisory;
  delete legacy.severitySources;
  delete legacy.provenanceRef;
  for (const finding of [
    legacy,
    {
      ...original,
      advisory: {
        schemaVersion: 1 as const,
        state: 'omitted' as const,
        assessments: [],
        references: [],
        conflicts: [],
        conflictState: 'unknown' as const,
        limitations: ['scan_budget' as const],
      },
    },
  ]) {
    const view = render(<VulnAdvisoryCard finding={finding} />);
    expect(screen.queryByText(/Источник severity:/)).toBeNull();
    expect(screen.getByText(finding.installedVersion, { selector: 'dd' })).toBeVisible();
    expect(screen.getByText('1.3', { selector: 'dd' })).toBeVisible();
    expect(screen.queryByText(/Расхождения источников:/)).toBeNull();
    expect(screen.queryByText('Согласованность источников неизвестна.')).not.toBeInTheDocument();
    expect(
      screen.queryByText('В сохранённых источниках эта версия исправления не указана.'),
    ).not.toBeInTheDocument();
    const dialog = openSourceDetails();
    expect(within(dialog).getByText('Согласованность источников неизвестна.')).toBeVisible();
    expect(
      within(dialog).getByText('В сохранённых источниках эта версия исправления не указана.'),
    ).toBeVisible();
    view.unmount();
  }
});
