import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScanProgressPanel } from '@/features/scans/ui/ScanProgressPanel/ScanProgressPanel';
import { parseCurrentStatus, scanChecks } from '@/shared/api/scans/scanTransport';

const id = '00000000-0000-4000-8000-000000000044';
// Real native DTO shape: running publishes durable outcomes, not measured elapsed-work percent.
// The 20s local observation below is controlled reproduction time, not a captured native duration.
function status(
  state: 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'cancelled',
  allChecked = false,
) {
  const outcomes = Object.fromEntries(scanChecks.map((check) => [check, allChecked ? 'checked' : null]));

  return parseCurrentStatus({
    scanId: id,
    state,
    checks: [...scanChecks],
    result: null,
    ...(allChecked
      ? {
          config: {
            checksVersion: 'image-config-user-v1',
            resourcePolicyVersion: 'image-config-policy-v1',
            supportedRuleIds: ['IMGCFG_USER_ROOT'],
            completedRuleIds: ['IMGCFG_USER_ROOT'],
            config: { outcome: 'checked' },
            rules: [{ ruleId: 'IMGCFG_USER_ROOT', outcome: 'checked' }],
            history: { outcome: 'unsupported', reason: 'RULE_NOT_IMPLEMENTED' },
            dockerfile: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
            iac: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
            findings: [],
          },
        }
      : {}),
    perCheck: Object.fromEntries(
      scanChecks.map((check) => [
        check,
        !allChecked
          ? null
          : check === 'config'
            ? {
                check,
                coverage: 'image',
                outcome: 'checked',
                checksVersion: 'image-config-user-v1',
                resourcePolicyVersion: 'image-config-policy-v1',
                supportedRuleIds: ['IMGCFG_USER_ROOT'],
                completedRuleIds: ['IMGCFG_USER_ROOT'],
                findingCount: 0,
              }
            : {
                check,
                coverage: 'image',
                outcome: 'checked',
                errorCode: null,
                scannerVersion: '0.69.3',
                checksVersion: 'trivy-0.69.3-archive-v1',
                checkedAt: '2026-11-02T00:00:00.000Z',
                ...(check === 'sbom' ? { componentCount: 1 } : { findingCount: 0 }),
              },
      ]),
    ),
    progress: {
      basis: 'durable-outcomes-v1',
      requestedChecks: [...scanChecks],
      outcomes,
      resolvedChecks: allChecked ? 4 : 0,
      checkedChecks: allChecked ? 4 : 0,
    },
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('friendly progress: no invented elapsed-work percentage', () => {
  it('distinguishes a reported current check from saved outcomes and unresolved checks', () => {
    const scan = status('running');
    const view = render(<ScanProgressPanel scan={{ ...scan, stage: 'secret' }} />);
    const timeline = screen.getByRole('list', { name: 'Результаты проверок' });
    const step = (name: string) => within(timeline).getByText(name).closest('li');
    expect(step('Поиск секретов')).toHaveAttribute('aria-current', 'step');
    expect(step('Уязвимости')).not.toHaveAttribute('aria-current');
    expect(step('Уязвимости')).toHaveTextContent('Ожидаем результат');

    const checkpoint = {
      ...scan,
      stage: 'secret',
      progress: { ...scan.progress!, outcomes: { secret: 'failed' as const }, resolvedChecks: 1 },
    };
    view.rerender(<ScanProgressPanel scan={checkpoint} />);
    expect(step('Поиск секретов')).toHaveTextContent('Ошибка проверки');
    expect(screen.getByText('Проверка продолжается')).toBeVisible();
    expect(step('Поиск секретов')).not.toHaveAttribute('data-step-state', 'done');
    expect(timeline.querySelector('[aria-current]')).toBeNull();
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('native running snapshots with no measurable stage stay indeterminate until confirmed completion (4-to-100 reproduction)', () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const running = status('running');
    expect(running.percent).toBeNull();
    const view = render(<ScanProgressPanel scan={running} />);
    now = 20000;
    view.rerender(<ScanProgressPanel scan={status('running')} />);
    const active = screen.getByRole('progressbar');
    const runningValue = active.getAttribute('value');
    const fabricatedPercent = screen.queryByText(/Оценка прогресса: ≈\d+%/);
    view.rerender(<ScanProgressPanel scan={status('completed', true)} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('group')).toHaveTextContent('100%');
    // The old implementation returns runningValue="4" here even though wire percent=null.
    expect({ wirePercent: running.percent, displayedRunningPercent: runningValue }).toEqual({
      wirePercent: null,
      displayedRunningPercent: null,
    });
    expect(fabricatedPercent).toBeNull();
  });

  it.each(['queued', 'running'] as const)(
    'unknown %s stage does not derive percentage from local time or check count',
    (state) => {
      let now = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const view = render(<ScanProgressPanel scan={status(state)} />);
      now = 600000;
      view.rerender(<ScanProgressPanel scan={status(state)} />);
      expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
      expect(screen.getByRole('group').textContent).not.toMatch(
        /(?:≈\d+%|\b100%|осталось\s+\d+\s*(?:сек|мин))/i,
      );
    },
  );

  it('all four durable outcomes while running do not stand in for authoritative completed status', () => {
    const running = status('running');
    const resolved = parseCurrentStatus({
      ...running,
      result: null,
      progress: {
        ...running.progress,
        outcomes: Object.fromEntries(scanChecks.map((check) => [check, 'checked'])),
        resolvedChecks: 4,
        checkedChecks: 4,
      },
    });
    render(<ScanProgressPanel scan={resolved} />);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    expect(screen.getByRole('group')).not.toHaveTextContent('100%');
    expect(screen.getByRole('group')).toHaveTextContent(/ожида|подтверж|итог/i);
  });

  it('unknown internal stage stays indeterminate without a local progress timer or raw stage name', () => {
    const interval = vi.spyOn(window, 'setInterval');
    render(<ScanProgressPanel scan={{ ...status('running'), stage: 'INTERNAL_PRIVATE_STAGE_CANARY' }} />);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    expect(screen.getByRole('group')).not.toHaveTextContent('INTERNAL_PRIVATE_STAGE_CANARY');
    expect(interval).not.toHaveBeenCalled();
  });

  it.each(['partial', 'failed', 'cancelled'] as const)(
    '%s is not completed100 even when every saved check is resolved',
    (state) => {
      render(<ScanProgressPanel scan={status(state, true)} />);
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
      expect(screen.getByRole('group')).not.toHaveTextContent('100%');
    },
  );
});
