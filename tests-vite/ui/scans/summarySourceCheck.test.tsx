import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { ScanSummaryPanel } from '@/features/report-summary';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import type { SummaryReply } from '@/shared/api/scans/llmSummaryClient';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import type { ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';
import { checkedAt, finding, image, meta, scanId, status as baseStatus } from './reportViewSynthetic';
import { findErrorToast, mountAiToasts } from './aiToasts';

const owner = 'source-check-owner';
const citedId = `vuln-${'a'.repeat(64)}`;
const prov = `target-${'b'.repeat(64)}`;
const absent = { value: null, state: 'missing', redacted: false } as const;
const assessment = {
  source: 'nvd',
  provenanceRef: prov,
  language: null,
  severity: 'MEDIUM',
  title: absent,
  description: absent,
  fixedVersion: '1.8',
  cvss: null,
} as const;
const cited: VulnFinding = {
  ...finding(1),
  findingId: citedId,
  provenanceRef: prov,
  fixedVersion: '2.1',
  packageName: 'cited-package',
  advisory: {
    schemaVersion: 1,
    state: 'available',
    references: [],
    limitations: [],
    conflictState: 'present',
    conflicts: ['fixedVersion'],
    assessments: [assessment, { ...assessment, source: 'osv', fixedVersion: null, severity: null }],
  },
};
const decoy = { ...finding(0), cveId: cited.cveId, packageName: 'not-the-source', fixedVersion: '99.0' };
const binding = {
  scanId,
  digest: baseStatus.digest!,
  platform: 'linux/amd64' as const,
  reportVersion: 'b'.repeat(64),
};
const context = {
  ...binding,
  enabled: false,
  summaryResultRead: true,
  disclosure: null,
  policyVersion: null,
};
const saved: SummaryReply = {
  ...binding,
  hypotheses: [{ kind: 'hypothesis', text: 'Установите 99.0 из образа latest.', citations: [citedId] }],
  scannerFacts: [{ check: 'vuln', findingId: citedId, severity: 'HIGH' }],
};
const status: ScanStatus = {
  ...baseStatus,
  checks: ['vuln'],
  perCheck: { vuln: { ...baseStatus.perCheck!.vuln!, findingCount: 2 } },
};
const json = (body: unknown, code = 200) =>
  new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } });

async function mount({
  row = cited,
  confirmed = true,
  reply = saved,
  publicCounts,
}: {
  row?: VulnFinding;
  confirmed?: boolean;
  reply?: SummaryReply;
  publicCounts?: ScanStatus['identifierCounts'];
} = {}) {
  const client = new QueryClient();
  const profile: Pick<ScanStatus, 'profile' | 'identifierCounts'> = publicCounts
    ? { profile: PUBLIC_IMAGE_PROFILE, identifierCounts: publicCounts }
    : {};
  const snapshot = { ...status, ...profile };
  transitionScanSession(owner, client, true);
  saveReportPreferences({ language: 'original', autoSummary: false });
  const { generation } = scanSession();
  const scope = ['live-scans', generation, owner] as const;
  const statusKey = [...scope, 'scan', scanId];

  if (confirmed) {
    client.setQueryData(statusKey, snapshot);
  }

  const transport = createAuthorizedScanTransport({
    subject: owner,
    currentSubject: () => (scanSession().generation === generation ? scanSession().subject : null),
  });
  const page = {
    ...profile,
    outcome: 'checked',
    coverage: 'image',
    image,
    platform: 'linux/amd64',
    scannerVersion: 'synthetic',
    checkedAt,
    findingCount: 2,
    nextCursor: null,
    findings: [decoy, row],
  };
  const full = { ...page, page: meta({ limit: 50, totalCount: 2, matchedCount: 2, returnedCount: 2 }) };
  const report = vi.fn(async (): Promise<Response> => json(full));
  const getContext = vi.fn(async (): Promise<Response> => json(context));
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input), 'http://localhost');

    if (init?.method !== 'GET' || !url.pathname.startsWith(`/api/v1/browser/scans/${scanId}/`)) {
      throw new Error('Unexpected request');
    }

    if (url.pathname.endsWith('/llm/context')) {
      return getContext();
    }

    if (url.pathname.endsWith('/llm/summary')) {
      return json(reply);
    }

    if (url.pathname.endsWith('/vuln')) {
      return url.searchParams.has('view') ? report() : json(page);
    }

    throw new Error('Unexpected read');
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <QueryClientProvider client={client}>
      <LiveScanContext.Provider value={{ scope, transport }}>
        <ScanSummaryPanel status={snapshot} transport={transport} />
      </LiveScanContext.Provider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByText('Прочитать объяснение и проверить его источники'));
  expect(report).not.toHaveBeenCalled();

  return { client, statusKey, report, getContext, full, user, fetcher };
}

const button = () => screen.getByRole('button', { name: /Сверить с источниками/ });
function deferredResponse() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

beforeEach(mountAiToasts);
afterEach(() => {
  cleanup();
  transitionScanSession(null, new QueryClient());
  vi.unstubAllGlobals();
});

it('verifies a legacy citation by exact finding ID, not prose, image tag or another row with the same CVE', async () => {
  const { user, report, getContext, fetcher } = await mount();
  const last = deferredResponse();
  getContext.mockResolvedValueOnce(json(context)).mockReturnValueOnce(last.promise);
  fetcher.mockClear();
  const toggle = button();
  expect(toggle).toHaveAccessibleName(/пакет cited-package, абзац 1/);
  toggle.focus();
  await user.keyboard('{Enter}');
  expect(report).toHaveBeenCalledTimes(1);
  expect(toggle).toHaveFocus();
  expect(screen.getByText('Проверяем находку в сохранённом отчёте…')).toBeVisible();
  expect(screen.queryByText('cited-package')).not.toBeInTheDocument();
  await act(async () => last.resolve(json(context)));
  expect(screen.getByText('cited-package')).toBeVisible();
  expect(screen.getByText('2.1', { selector: 'code' })).toBeVisible();
  const assessments = screen.getByRole('list', { name: 'Оценки источников' });
  expect(assessments).toHaveTextContent('nvd: исправление — 1.8; опасность — MEDIUM');
  expect(assessments).toHaveTextContent('osv: исправление — версия не указана; опасность — неизвестна');
  expect(screen.getByText('Источники расходятся: версия исправления.')).toBeVisible();
  const content = document.getElementById(toggle.getAttribute('aria-controls')!)!;
  expect(content).not.toHaveTextContent(/99\.0|not-the-source|latest/);
  expect(toggle).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(within(content).queryByText('cited-package')).not.toBeInTheDocument();
  expect(
    fetcher.mock.calls.map(([url]) => new URL(String(url), 'http://localhost').pathname.split('/').pop()),
  ).toEqual(['context', 'vuln', 'context']);
  expect(
    fetcher.mock.calls.every(([, init]) => init?.method === 'GET' && init.credentials === 'same-origin'),
  ).toBe(true);
});

it.each(['findingId', 'reusedId', 'assessment', 'snapshot', 'version', 'denied'])(
  'does not publish unconfirmed evidence: %s',
  async (failure) => {
    const view = await mount();

    if (failure === 'findingId') {
      view.report.mockResolvedValueOnce(
        json({ ...view.full, findings: [decoy, { ...cited, findingId: 'other-id' }] }),
      );
    }

    if (failure === 'reusedId') {
      view.report.mockResolvedValueOnce(
        json({ ...view.full, findings: [decoy, { ...cited, installedVersion: '99.0' }] }),
      );
    }

    if (failure === 'assessment') {
      view.report.mockResolvedValueOnce(
        json({
          ...view.full,
          findings: [
            decoy,
            {
              ...cited,
              advisory: { ...cited.advisory, assessments: [{ ...assessment, fixedVersion: '99.0' }] },
            },
          ],
        }),
      );
    }

    if (failure === 'snapshot') {
      view.report.mockResolvedValueOnce(json({ ...view.full, checkedAt: '2026-03-01T00:00:00Z' }));
    }

    if (failure === 'version') {
      view.getContext
        .mockResolvedValueOnce(json(context))
        .mockResolvedValueOnce(json({ ...context, reportVersion: 'c'.repeat(64) }));
    }

    if (failure === 'denied') {
      view.report.mockResolvedValueOnce(json({}, 403));
    }

    await view.user.click(button());
    expect(await findErrorToast('Не удалось подтвердить источник.')).toBeVisible();
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('cited-package')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Оценки источников' })).not.toBeInTheDocument();
    expect(view.fetcher.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  },
);

it.each(['owner', 'snapshot'] as const)('rejects a late response after the %s changes', async (change) => {
  const view = await mount();
  const pending = deferredResponse();
  view.report.mockReturnValueOnce(pending.promise);
  await view.user.click(button());
  await waitFor(() => expect(view.report).toHaveBeenCalledTimes(1));
  act(() => {
    if (change === 'owner') {
      transitionScanSession(null, view.client);
    } else {
      void view.client.invalidateQueries({ queryKey: view.statusKey, refetchType: 'none' });
    }
  });
  await act(async () => pending.resolve(json(view.full)));
  expect(screen.queryByText('cited-package')).not.toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Оценки источников' })).not.toBeInTheDocument();
});

it('does not start a report read without confirmed owner-scoped status', async () => {
  const view = await mount({ confirmed: false });
  expect(screen.getByText(/Сверка недоступна/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Сверить с источниками/ })).not.toBeInTheDocument();
  expect(view.report).not.toHaveBeenCalled();
});

it.each([
  undefined,
  {
    schemaVersion: 1,
    state: 'omitted',
    assessments: [],
    references: [],
    conflicts: [],
    conflictState: 'unknown',
    limitations: ['finding_budget'],
  },
] as const)('keeps absent package fix and absent/omitted advisory unknown', async (advisory) => {
  const view = await mount({
    row: {
      ...cited,
      fixedVersion: null,
      advisory: advisory
        ? { ...advisory, assessments: [], references: [], conflicts: [], limitations: ['finding_budget'] }
        : undefined,
    },
  });
  await view.user.click(button());
  expect(await screen.findByText('cited-package')).toBeVisible();
  expect(screen.getByText(/Версия исправления по отчёту:/)).toHaveTextContent(
    'Версия исправления по отчёту: не указана',
  );
  expect(
    screen.getByText(
      advisory ? 'Оценки источников не включены в отчёт.' : 'В отчёте нет оценок отдельных источников.',
    ),
  ).toBeVisible();
  expect(screen.getByText('Согласованность всех источников не подтверждена.')).toBeVisible();
});

it.each([
  ['TEMP-1234567-ABCDEF', { cve: 1, debianTemp: 1 }],
  ['DLA-1234-1', { cve: 1, debianTemp: 0, debianDla: 1 }],
] as const)('does not offer verification for legacy non-CVE citations: %s', async (cveId, publicCounts) => {
  const view = await mount({ row: { ...cited, cveId, ecosystem: 'deb' }, publicCounts });
  expect(screen.getByText(saved.hypotheses[0].text)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Сверить с источниками/ })).not.toBeInTheDocument();
  expect(view.report).not.toHaveBeenCalled();
});

it('checks reportVersion before issuing a full report read', async () => {
  const view = await mount();
  view.getContext.mockResolvedValueOnce(json({ ...context, reportVersion: 'c'.repeat(64) }));
  await view.user.click(button());
  expect(await findErrorToast('Не удалось подтвердить источник.')).toBeVisible();
  expect(view.report).not.toHaveBeenCalled();
});

it('keeps the expanded evidence attached to the selected paragraph even for repeated citations', async () => {
  const view = await mount({ reply: { ...saved, hypotheses: [...saved.hypotheses, ...saved.hypotheses] } });
  const [first, second] = screen.getAllByRole('button', { name: /Сверить с источниками/ });
  await view.user.click(second);
  expect(await screen.findByText('cited-package')).toBeVisible();
  expect(second).toHaveAttribute('aria-expanded', 'true');
  expect(first).toHaveAttribute('aria-expanded', 'false');
  expect(document.getElementById(first.getAttribute('aria-controls')!)).not.toHaveTextContent(
    'cited-package',
  );
});

it('shows differing reported fix versions and preserves unknown data', async () => {
  const row: VulnFinding = {
    ...cited,
    advisory: {
      schemaVersion: 1,
      state: 'available',
      references: [],
      limitations: ['assessment_limit'],
      conflictState: 'unknown',
      conflicts: [],
      assessments: [
        assessment,
        { ...assessment, source: 'alpine', fixedVersion: '2.1' },
        { ...assessment, source: 'osv', fixedVersion: null },
      ],
    },
  };
  const view = await mount({ row });
  await view.user.click(button());
  const assessments = await screen.findByRole('list', { name: 'Оценки источников' });
  expect(assessments).toHaveTextContent('nvd: исправление — 1.8');
  expect(assessments).toHaveTextContent('alpine: исправление — 2.1');
  expect(assessments).toHaveTextContent('osv: исправление — версия не указана');
  expect(screen.getByText('Источники расходятся: версия исправления.')).toBeVisible();
  expect(screen.getByText('Согласованность всех источников не подтверждена.')).toBeVisible();
});

it('does not offer verification when detailed saved facts disagree with the report', async () => {
  const view = await mount({
    reply: {
      ...saved,
      scannerFacts: [
        {
          check: 'vuln',
          findingId: citedId,
          severity: 'HIGH',
          cveId: cited.cveId,
          identifierKind: 'cve',
          provenanceRef: prov,
          ecosystem: cited.ecosystem,
          severitySources: ['nvd'],
          advisoryState: 'unknown',
          packageName: cited.packageName,
          installedVersion: cited.installedVersion,
          fixedVersion: '7.0',
          fixedVersionReported: true,
        },
      ],
    },
  });
  expect(screen.getByText(saved.hypotheses[0].text)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Сверить с источниками/ })).not.toBeInTheDocument();
  expect(view.report).not.toHaveBeenCalled();
});

it('hides already displayed evidence when the confirmed snapshot becomes stale', async () => {
  const view = await mount();
  await view.user.click(button());
  expect(await screen.findByRole('list', { name: 'Оценки источников' })).toBeVisible();
  act(() => {
    void view.client.invalidateQueries({ queryKey: view.statusKey, refetchType: 'none' });
  });
  expect(screen.queryByRole('list', { name: 'Оценки источников' })).not.toBeInTheDocument();
  expect(screen.getByText(/Сверка недоступна/)).toBeVisible();
  expect(screen.getByText('Прочитать объяснение и проверить его источники')).toHaveFocus();
});
