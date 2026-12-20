import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import { vulnerabilityTriage } from '@/features/scans/report/model/vulnerabilityTriage';
import type { VulnFinding } from '@/shared/api/scans/scanTransport';
import type { AdvisoryV1 } from '@/shared/api/scans/vulnAdvisory';
import { finding } from './reportViewSynthetic';

const missing = { state: 'missing', value: null, redacted: false } as const;
const alpine: AdvisoryV1['assessments'][number] = {
  source: 'alpine',
  provenanceRef: `target-${'a'.repeat(64)}`,
  title: missing,
  description: missing,
  language: null,
  severity: null,
  fixedVersion: '2.0',
  cvss: null,
};
const advisory: AdvisoryV1 = {
  schemaVersion: 1,
  state: 'available',
  assessments: [alpine, { ...alpine, source: 'nvd', severity: 'HIGH', fixedVersion: null }],
  conflicts: [],
  conflictState: 'none',
  limitations: [],
  references: [],
};

afterEach(cleanup);

it('does not attribute the scanner verdict to known vendor names when the source union includes unknown', ({
  onTestFinished,
}) => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  onTestFinished(() => fetch.mockRestore());
  const row: VulnFinding = {
    ...finding(1),
    advisory: {
      ...advisory,
      assessments: [
        ...advisory.assessments,
        { ...alpine, source: 'unknown', severity: 'HIGH', fixedVersion: null },
        { ...alpine, source: 'osv' },
      ],
    },
    severitySources: ['ghsa', 'nvd', 'unknown'],
  };
  render(
    <ul>
      <VulnAdvisoryCard finding={row} />
    </ul>,
  );
  const headline = screen.getByText('Высокая оценка').closest('.scan-vuln-row__headline');
  expect(headline).not.toHaveTextContent(/ghsa|nvd|unknown/);
  fireEvent.click(screen.getByRole('button', { name: 'Подробности находки' }));
  const dialog = screen.getByRole('dialog', { name: /Подробности находки/ });
  expect(
    within(dialog).getByText(/Оценка опасности и версия с исправлением могут поступать из разных источников/),
  ).toBeVisible();
  expect(within(dialog).getByText('Источники оценки: ghsa, nvd, не указан.')).toBeVisible();
  expect(within(dialog).getByLabelText('Источник nvd')).toHaveTextContent(
    'Оценка: HIGH · Версия исправления: не указана',
  );
  for (const source of ['alpine', 'osv']) {
    expect(within(dialog).getByLabelText(`Источник ${source}`)).toHaveTextContent('Версия исправления: 2.0');
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('recognizes a matching version assessment even when its source is unknown', () => {
  expect(
    vulnerabilityTriage({
      ...finding(1),
      advisory: { ...advisory, assessments: [{ ...alpine, source: 'unknown' }] },
    }),
  ).toMatchObject({ fixedVersion: '2.0', hasMatchingFixAssessment: true });
});

it('keeps explicit conflicts ahead of a reported version, even when further conflicts are unknown', () => {
  const row: VulnFinding = {
    ...finding(2),
    advisory: {
      ...advisory,
      assessments: [alpine, { ...alpine, source: 'nvd', fixedVersion: '2.1' }],
      conflicts: ['fixedVersion'],
      conflictState: 'unknown',
    },
  };
  render(
    <ul>
      <VulnAdvisoryCard finding={row} />
    </ul>,
  );
  expect(vulnerabilityTriage(row).queue).toBe('conflict');
  const priority = screen.getByText('Расхождения источников: версия исправления.');
  expect(priority).toBeVisible();
  const card = within(priority.closest('li')!);
  fireEvent.click(card.getByRole('button', { name: 'Подробности находки' }));
  const dialog = screen.getByRole('dialog', { name: /Подробности находки/ });
  expect(within(dialog).getByText('Согласованность источников неизвестна.')).toBeVisible();
  expect(within(dialog).getByText(/Версия исправления: 2\.1/)).toBeVisible();
  expect(card.getByText('2.0', { selector: 'dd' })).toBeVisible();
});

it.each([null, '', '  '])(
  'treats a missing version (%j) as unknown, even with a critical scanner assessment',
  (fixedVersion) => {
    const row = { ...finding(3, 'CRITICAL'), fixedVersion };
    render(
      <ul>
        <VulnAdvisoryCard finding={row} />
      </ul>,
    );
    expect(vulnerabilityTriage(row).queue).toBe('needsData');
    expect(screen.getByText('Критическая оценка')).toBeVisible();
    expect(screen.getByText('Не указана', { selector: 'dd' })).toBeVisible();
  },
);

it('does not downgrade unknown severity or infer a conflict from different advisory wording', () => {
  const row = { ...finding(4, 'UNKNOWN'), advisory };
  expect(vulnerabilityTriage(row)).toMatchObject({ queue: 'needsData', fixedVersion: '2.0' });
  const wordingOnly: AdvisoryV1 = {
    ...advisory,
    conflicts: ['title', 'description'],
    conflictState: 'present',
  };
  expect(vulnerabilityTriage({ ...finding(5, 'MEDIUM'), advisory: wordingOnly }).queue).toBe('otherWithFix');
  for (const field of ['severity', 'cvss'] as const) {
    const conflicting: AdvisoryV1 = { ...advisory, conflicts: [field], conflictState: 'present' };
    expect(vulnerabilityTriage({ ...finding(5), advisory: conflicting }).queue).toBe('conflict');
  }
});

it('keeps source attribution and agreement unknown for legacy or omitted advisory, independently of a reported version', () => {
  const omitted: AdvisoryV1 = {
    ...advisory,
    state: 'omitted',
    assessments: [],
    conflictState: 'unknown',
    limitations: ['scan_budget'],
  };
  for (const evidence of [undefined, omitted]) {
    expect(
      vulnerabilityTriage({ ...finding(6), advisory: evidence, severitySources: ['nvd'] }),
    ).toMatchObject({
      queue: 'highWithFix',
      fixedVersion: '2.0',
      hasMatchingFixAssessment: false,
      agreementUnknown: true,
    });
  }
});
