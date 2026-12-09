import { describe, expect, it } from 'vitest';
import { formatReportCoverageText } from '@/features/scans/report/model/formatReportCoverageText';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

const digest = `sha256:${'a'.repeat(64)}`;
const status: ScanStatus = {
  scanId: 'private-scan-id',
  state: 'partial',
  digest,
  imageReference: `private-registry.example/account/repo@${digest}`,
  platform: 'linux/amd64',
  checks: ['sbom', 'vuln', 'config'],
  perCheck: {
    sbom: { check: 'sbom', coverage: 'image', outcome: 'failed', errorCode: 'PRIVATE_ERROR' },
    vuln: {
      check: 'vuln',
      coverage: 'image',
      outcome: 'checked',
      scannerVersion: 'PRIVATE_VERSION',
      findingCount: 123,
      os: { outcome: 'checked' },
      node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' },
    },
    config: null,
  },
};

const expected = [
  'Охват проверки · сохранённый отчёт',
  `Digest: ${digest}`,
  'Платформа: linux/amd64',
  '',
  'Зафиксированные исходы:',
  'Состав пакетов (SBOM): Сбой · не проверено',
  'Уязвимости: Выполнено',
  'Системные пакеты: Выполнено',
  'Пакеты приложения (Node/npm): Не поддерживается',
  '',
  'Не доказано сохранённым отчётом:',
  'Отсутствие пакетов Node.js',
  'Конфигурация образа',
  '',
  'Не запрашивалось:',
  'Поиск секретов',
  '',
  '«Выполнено» означает завершение проверки. Отчёт — не гарантия безопасности.',
].join('\n');

describe('saved report coverage text', () => {
  it('exports only the allowlist and keeps unproven and unrequested coverage separate', () => {
    const withPrivateData = {
      ...status,
      account: 'private@example.test',
      findings: [{ findingId: 'CVE-2099-9999', value: 'SYNTHETIC_SECRET_VALUE' }],
    };
    expect(formatReportCoverageText(withPrivateData, false)).toBe(expected);
    expect(formatReportCoverageText(withPrivateData, true)).toBe(`[ДЕМО] ${expected}`);
  });

  it('preserves skipped and unauthorized as outcomes of requested checks', () => {
    const text = formatReportCoverageText(
      {
        ...status,
        checks: ['secret', 'sbom'],
        perCheck: {
          secret: { check: 'secret', coverage: 'image', outcome: 'not_authorized' },
          sbom: { check: 'sbom', coverage: 'image', outcome: 'skipped' },
        },
      },
      false,
    );
    expect(text).toContain('Поиск секретов: Нет разрешения\nСостав пакетов (SBOM): Пропущено');
    expect(text).toContain('Не запрашивалось:\nУязвимости\nКонфигурация образа');
  });

  it('does not present a progress checkpoint as a published result', () => {
    const text = formatReportCoverageText(
      {
        ...status,
        state: 'cancelled',
        perCheck: undefined,
        progress: {
          basis: 'durable-outcomes-v1',
          requestedChecks: ['sbom', 'vuln', 'config'],
          outcomes: { sbom: 'checked', vuln: null },
          checkedChecks: 1,
          resolvedChecks: 1,
        },
      },
      false,
    );
    expect(text).not.toContain('Состав пакетов (SBOM): Выполнено');
    expect(text).toContain(
      'Не доказано сохранённым отчётом:\nСостав пакетов (SBOM)\nУязвимости\nКонфигурация образа',
    );
  });

  it('does not infer OS or Node coverage from a checked vulnerability category', () => {
    const text = formatReportCoverageText(
      {
        ...status,
        checks: ['vuln'],
        perCheck: { vuln: { check: 'vuln', coverage: 'image', outcome: 'checked' } },
      },
      false,
    );
    expect(text).toContain('Уязвимости: Выполнено');
    expect(text).toContain(
      'Не доказано сохранённым отчётом:\nСистемные пакеты\nПакеты приложения (Node/npm)\nОтсутствие пакетов Node.js',
    );
  });

  it.each<Partial<ScanStatus>>([
    { state: 'queued' },
    { state: 'running' },
    { state: 'cancelling' },
    { digest: undefined },
    { imageReference: 'library/alpine:latest' },
    { platform: 'linux/amd64\nprivate@example.test' },
    { checks: undefined },
  ])('refuses a snapshot without terminal state, pinned target or known request: %j', (patch) => {
    expect(formatReportCoverageText({ ...status, ...patch }, false)).toBeNull();
  });
});
