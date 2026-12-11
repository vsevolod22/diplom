import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatVulnTaskText } from '@/features/scans/report/model/formatVulnTaskText';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import type { VulnFinding } from '@/shared/api/scans/scanTransport';
import type { AdvisoryV1 } from '@/shared/api/scans/vulnAdvisory';

const outside = 'SYNTHETIC_OUTSIDE_TASK_TEXT';
const fix = '1:2.3.5-1+deb12u1~bpo12+1';
const finding: VulnFinding = {
  cveId: 'CVE-2026-12345',
  ecosystem: 'deb',
  packageName: 'example-lib',
  installedVersion: '1:2.3.4-1',
  fixedVersion: fix,
  severity: 'HIGH',
  findingId: `finding-${outside}`,
  provenanceRef: `target-${'a'.repeat(64)}`,
};
const cveLines = ['CVE ID: CVE-2026-12345', 'Пакет: example-lib', 'Установленная версия: 1:2.3.4-1'];
const fixedLine = 'Исправление по отчёту: 1:2.3.5-1+deb12u1~bpo12+1';
const expected = [...cveLines, fixedLine, 'Источники с таким исправлением в отчёте: ubuntu'].join('\n');
const assessment: AdvisoryV1['assessments'][number] = {
  source: 'ubuntu',
  provenanceRef: `target-${'b'.repeat(64)}`,
  title: { state: 'available', value: outside, redacted: false },
  description: { state: 'available', value: outside, redacted: false },
  language: 'ru',
  fixedVersion: fix,
  severity: null,
  cvss: null,
};
const advisory: AdvisoryV1 = {
  schemaVersion: 1,
  state: 'available',
  assessments: [assessment],
  references: [
    { kind: 'canonical', authority: 'nvd', url: 'https://nvd.nist.gov/vuln/detail/CVE-2026-12345' },
  ],
  conflicts: [],
  conflictState: 'none',
  limitations: [],
};
const findingWithExtra = {
  ...finding,
  advisory,
  severitySources: ['nvd'],
  rawAdvisory: outside,
  chatHistory: [{ text: outside }],
  aiAnswer: outside,
} satisfies VulnFinding & Record<string, unknown>;

const previewName = 'Текст для задачи';
const copyName = 'Скопировать текст';
const triggerName = 'Скопировать для задачи: CVE-2026-12345, example-lib';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('task text allowlist', () => {
  it('preserves the complete reported fix and copies only a stored matching source', () => {
    expect(formatVulnTaskText(findingWithExtra)).toBe(expected);
  });

  it('keeps a compound report value verbatim without attributing it to a source for only one version', () => {
    expect(formatVulnTaskText({ ...findingWithExtra, fixedVersion: `${fix}, 2.4.1` })).toBe(
      [...cveLines, `${fixedLine}, 2.4.1`, 'Источники оценки опасности в отчёте: nvd'].join('\n'),
    );
  });

  it('omits unconfirmed sources and states missing fix information without claiming there is no fix', () => {
    expect(
      formatVulnTaskText({
        ...finding,
        fixedVersion: null,
        severitySources: ['unknown'],
        advisory: { ...advisory, assessments: [] },
      }),
    ).toBe([...cveLines, 'Сведений об исправлении нет.'].join('\n'));
  });

  it.each([
    ['DLA-1234-1', 'Debian DLA advisory (не CVE)'],
    ['TEMP-1234567-ABCDEF', 'Debian advisory (не CVE)'],
  ])('labels %s as Debian and keeps its saved severity source separate from the fix', (cveId, label) => {
    expect(formatVulnTaskText({ ...finding, cveId, severitySources: ['debian', 'unknown'] })).toBe(
      [
        `${label}: ${cveId}`,
        'Пакет: example-lib',
        'Установленная версия: 1:2.3.4-1',
        fixedLine,
        'Источники оценки опасности в отчёте: debian',
      ].join('\n'),
    );
  });

  it('keeps the report value in a conflict without attributing it to a source with a different fix', () => {
    expect(
      formatVulnTaskText({
        ...finding,
        advisory: {
          ...advisory,
          assessments: [assessment, { ...assessment, source: 'nvd', fixedVersion: '9.9' }],
          conflicts: ['fixedVersion'],
          conflictState: 'present',
        },
      }),
    ).toBe(
      [
        ...cveLines,
        fixedLine,
        'Источники расходятся в сведениях об исправлении.',
        'Источники с таким исправлением в отчёте: ubuntu',
      ].join('\n'),
    );
  });
});

describe('copy for a task from the advisory card', () => {
  it('previews first, copies exactly that plain text, and announces the result without egress', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network request'));
    render(
      <ul>
        <VulnAdvisoryCard finding={findingWithExtra} />
      </ul>,
    );
    const trigger = screen.getByRole('button', { name: triggerName });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: previewName })).not.toBeInTheDocument();

    await user.tab();
    expect(screen.getByRole('link', { name: 'CVE.org · открыть запись' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'NVD · открыть запись' })).toHaveFocus();
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(writeText).not.toHaveBeenCalled();
    const preview = screen.getByRole('textbox', { name: previewName });
    expect(preview).toHaveValue(expected);
    expect(preview).toHaveAttribute('readonly');
    await user.tab();
    expect(preview).toHaveFocus();

    await user.tab();
    const copy = screen.getByRole('button', { name: copyName });
    expect(copy).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expected);
    expect(writeText.mock.calls[0][0]).not.toContain(outside);
    expect(copy).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Текст скопирован.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the preview selectable and announces how to copy after a clipboard refusal', async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    render(
      <ul>
        <VulnAdvisoryCard finding={finding} />
      </ul>,
    );
    const trigger = screen.getByRole('button', { name: triggerName });
    await user.click(trigger);
    const copy = screen.getByRole('button', { name: copyName });
    await user.click(copy);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Не удалось скопировать. Выделите текст выше и скопируйте вручную.',
    );
    expect(copy).toHaveFocus();
    const preview = screen.getByRole('textbox', { name: previewName }) as HTMLTextAreaElement;
    await user.tab({ shift: true });
    expect(preview).toHaveFocus();
    expect(preview).not.toBeDisabled();
    preview.select();
    expect(preview.value.slice(preview.selectionStart, preview.selectionEnd)).toBe(
      [...cveLines, fixedLine].join('\n'),
    );
    expect(writeText).toHaveBeenCalledTimes(1);

    await user.click(trigger);
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole('textbox', { name: previewName })).not.toBeInTheDocument();
    await user.click(trigger);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('prevents another write while the clipboard promise is pending without moving focus', async () => {
    const user = userEvent.setup();
    let finishCopy!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishCopy = resolve;
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockReturnValue(pending);
    render(
      <ul>
        <VulnAdvisoryCard finding={finding} />
      </ul>,
    );
    await user.click(screen.getByRole('button', { name: triggerName }));
    const copy = screen.getByRole('button', { name: copyName });
    await user.click(copy);
    expect(copy).toHaveAttribute('aria-disabled', 'true');
    expect(copy).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Копирование…');
    await user.keyboard('{Enter}');
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => {
      finishCopy();
    });
    expect(copy).toHaveFocus();
    expect(copy).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByRole('status')).toHaveTextContent('Текст скопирован.');
  });
});
