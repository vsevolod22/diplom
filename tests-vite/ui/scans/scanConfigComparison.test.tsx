import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ScanConfigComparison } from '@/features/scans/comparison/presentation';
import type { ScanSnapshot } from '@/features/scans/comparison/analysis';
import type { ImageConfigReport } from '@/shared/api/scans/imageConfigReport';
import { parseCurrentStatus } from '@/shared/api/scans/scanTransport';

const ruleId = 'IMGCFG_USER_ROOT';
const checksVersion = 'image-config-user-v1';
const resourcePolicyVersion = 'image-config-policy-v1';
const digest = (char: string) => `sha256:${char.repeat(64)}`;
type Classification = ImageConfigReport['findings'][number]['classification'];

function snapshot(side: 'a' | 'b', classification?: Classification): ScanSnapshot {
  const manifestDigest = digest(side);
  const config: ImageConfigReport = {
    checksVersion,
    resourcePolicyVersion,
    supportedRuleIds: [ruleId],
    completedRuleIds: [ruleId],
    config: { outcome: 'checked' },
    rules: [{ ruleId, outcome: 'checked' }],
    history: { outcome: 'unsupported', reason: 'RULE_NOT_IMPLEMENTED' },
    dockerfile: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
    iac: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
    findings: classification
      ? [
          {
            findingId: digest('c'),
            ruleId,
            category: 'image-config',
            severity: 'MEDIUM',
            severitySource: checksVersion,
            classification,
            message:
              classification === 'DEFAULT_ROOT'
                ? 'Image metadata uses the default root user.'
                : 'Image metadata declares numeric UID 0.',
            recommendation:
              'Set an explicit non-zero numeric image user; verify runtime identity separately.',
            location: '/config/User',
            manifestDigest,
            configDigest: digest('d'),
            platform: { os: 'linux', architecture: 'amd64' },
          },
        ]
      : [],
  };
  return {
    status: parseCurrentStatus({
      scanId: side,
      state: side === 'a' ? 'completed' : 'partial',
      profile: 'public-hub-amd64-v1',
      checks: ['config'],
      digest: manifestDigest,
      platform: 'linux/amd64',
      imageReference: `registry-1.docker.io/example/image@${manifestDigest}`,
      config,
      result: {
        check: 'config',
        coverage: 'image',
        outcome: 'checked',
        checksVersion,
        resourcePolicyVersion,
        supportedRuleIds: [ruleId],
        completedRuleIds: [ruleId],
        findingCount: config.findings.length,
      },
    }),
    invalidReports: [],
  };
}

function patchStatus(snapshot: ScanSnapshot, changes: Partial<ScanSnapshot['status']>): ScanSnapshot {
  return { ...snapshot, status: { ...snapshot.status, ...changes } };
}

// Deliberately malformed snapshots also exercise the component's evidence boundary.
function patchReport(snapshot: ScanSnapshot, changes: Record<string, unknown>): ScanSnapshot {
  return patchStatus(snapshot, { config: { ...snapshot.status.config, ...changes } as ImageConfigReport });
}

function row(region: HTMLElement, side: 'A' | 'B') {
  const marker = within(region).getByText(side, { selector: 'dt' });
  return within(marker.closest('dt')!.parentElement!).getByRole('definition');
}

const title = 'Настройки образа: USER';
const changed = 'Классификация USER различается.';
afterEach(cleanup);

it('compares saved USER classifications in A/B order and limits the scope to image metadata', () => {
  const a = snapshot('a', 'DEFAULT_ROOT');
  const b = snapshot('b', 'NUMERIC_ROOT');
  const view = render(<ScanConfigComparison a={a} b={b} />);
  let region = screen.getByRole('region', { name: title });
  expect(within(region).getByRole('heading', { name: title })).toBeVisible();
  expect(row(region, 'A')).toHaveTextContent('DEFAULT_ROOT');
  expect(row(region, 'B')).toHaveTextContent('NUMERIC_ROOT');
  expect(within(region).getByText(changed)).toBeVisible();
  const scope = within(region).getByText(/Метаданные образа.*запущенного контейнера не проверялись/);
  expect(scope).not.toBeVisible();
  fireEvent.click(within(region).getByText('Что проверялось'));
  expect(scope).toBeVisible();

  view.rerender(<ScanConfigComparison a={b} b={a} />);
  region = screen.getByRole('region', { name: title });
  expect(row(region, 'A')).toHaveTextContent('NUMERIC_ROOT');
  expect(row(region, 'B')).toHaveTextContent('DEFAULT_ROOT');
});

it('labels a checked empty report only as nonzero numeric UID, including a saved cancelled checkpoint', () => {
  const b = patchStatus(snapshot('b'), { state: 'cancelled' });
  const view = render(<ScanConfigComparison a={snapshot('a', 'NUMERIC_ROOT')} b={b} />);
  expect(row(screen.getByRole('region', { name: title }), 'B')).toHaveTextContent(
    'Ненулевой числовой UID',
  );
  expect(screen.getByText(changed)).toBeVisible();
  view.rerender(<ScanConfigComparison a={snapshot('a')} b={b} />);
  expect(screen.getByText('Классификация USER совпадает.')).toBeVisible();
});

it('omits explicit no-request pairs but keeps unknown, requested-without-report and one-sided states visible', () => {
  const notRequested = patchStatus(snapshot('b'), {
    checks: ['secret'],
    config: undefined,
    perCheck: undefined,
  });
  const unknown = patchStatus(notRequested, { checks: undefined });
  const requested = patchStatus(unknown, { checks: ['config'], perCheck: { config: null } });
  const a = snapshot('a', 'DEFAULT_ROOT');
  const view = render(<ScanConfigComparison a={notRequested} b={notRequested} />);
  expect(screen.queryByRole('region', { name: title })).not.toBeInTheDocument();
  for (const [b, label] of [
    [notRequested, 'Проверка USER не запрашивалась.'],
    [unknown, 'Неизвестно, запрашивалась ли проверка USER.'],
    [requested, 'Нет сохранённого результата проверки USER.'],
  ] as const) {
    view.rerender(<ScanConfigComparison a={a} b={b} />);
    expect(row(screen.getByRole('region', { name: title }), 'B')).toHaveTextContent(label);
    expect(screen.getByText('Несопоставимо.')).toBeVisible();
    expect(screen.queryByText(changed)).not.toBeInTheDocument();
  }
});

const ready = snapshot('b');
const root = snapshot('b', 'NUMERIC_ROOT');
const failedCoverage = { outcome: 'failed', reason: 'INVALID_CONFIG' } as const;
const unsupportedCoverage = { outcome: 'unsupported', reason: 'USER_NOT_RESOLVABLE' } as const;
const skippedCoverage = { outcome: 'skipped', reason: 'CHECK_DISABLED' } as const;
const withCoverage = (
  coverage: typeof failedCoverage | typeof unsupportedCoverage | typeof skippedCoverage,
) => patchReport(ready, { config: coverage, completedRuleIds: [], rules: [{ ruleId, ...coverage }] });

it.each([
  ['running', patchStatus(ready, { state: 'running' })],
  ['missing pinned reference', patchStatus(ready, { imageReference: undefined })],
  ['missing platform', patchStatus(ready, { platform: undefined })],
  [
    'truncated digest',
    patchStatus(ready, {
      digest: 'sha256:bb',
      imageReference: 'registry-1.docker.io/example/image@sha256:bb',
    }),
  ],
  ['mismatched reference digest', patchStatus(ready, { digest: digest('a') })],
  ['missing repository', patchStatus(ready, { imageReference: `@${digest('b')}` })],
  [
    'different repository',
    patchStatus(ready, { imageReference: `registry-1.docker.io/example/other@${digest('b')}` }),
  ],
  ['different platform', patchStatus(ready, { platform: 'linux/arm64' })],
  ['missing supported rule', patchReport(ready, { supportedRuleIds: [] })],
  ['missing completed rule', patchReport(ready, { completedRuleIds: [] })],
  ['missing rule row', patchReport(ready, { rules: [] })],
  ['inconsistent rule outcome', patchReport(ready, { rules: [{ ruleId, ...failedCoverage }] })],
  ['unknown rule version', patchReport(ready, { checksVersion: 'future' })],
  ['unknown policy version', patchReport(ready, { resourcePolicyVersion: 'future' })],
  ['missing projection result', patchStatus(ready, { perCheck: { config: null } })],
  [
    'inconsistent projected count',
    patchStatus(ready, { perCheck: { config: { ...ready.status.perCheck!.config!, findingCount: 1 } } }),
  ],
  ['failed report', withCoverage(failedCoverage)],
  ['unsupported report', withCoverage(unsupportedCoverage)],
  ['skipped report', withCoverage(skippedCoverage)],
  [
    'unbound manifest finding',
    patchReport(root, { findings: [{ ...root.status.config!.findings[0], manifestDigest: digest('a') }] }),
  ],
  [
    'unbound platform finding',
    patchReport(root, {
      findings: [{ ...root.status.config!.findings[0], platform: { os: 'linux', architecture: 'arm64' } }],
    }),
  ],
] satisfies Array<[string, ScanSnapshot]>)('does not compare %s', (_, b) => {
  render(<ScanConfigComparison a={snapshot('a', 'DEFAULT_ROOT')} b={b} />);
  expect(screen.getByText('Несопоставимо.')).toBeVisible();
  expect(screen.queryByText(changed)).not.toBeInTheDocument();
  expect(row(screen.getByRole('region', { name: title }), 'B')).not.toHaveTextContent('NUMERIC_ROOT');
});
