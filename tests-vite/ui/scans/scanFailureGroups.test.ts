import { describe, expect, it } from 'vitest';
import { groupScanFailures } from '@/pages/scans/list/ScanFailureSummary/scanFailureGroups';
import type { ScanStatus, ScanSummary } from '@/shared/api/scans/scanTransport';

function summary(scanId: string): ScanSummary {
  return { scanId, targetLabel: `image:${scanId}`, state: 'failed' };
}

const first = summary('a');
const second = summary('b');
const failed = { check: 'secret', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED' } as const;
const detail = { reason: 'RESOURCE_LIMIT', stage: 'archive' } as const;

describe('groupScanFailures', () => {
  it('groups by detailed reason and stage, not by resource, check, or number of occurrences', () => {
    const status: ScanStatus = {
      ...first,
      state: 'partial',
      stage: 'vuln',
      perCheck: {
        secret: { ...failed, failureDetail: { ...detail, resource: 'entries' } },
        sbom: { ...failed, check: 'sbom', failureDetail: { ...detail, resource: 'file_bytes' } },
        vuln: { ...failed, check: 'vuln', failureDetail: { ...detail, stage: 'download' } },
        config: { ...failed, check: 'config', failureDetail: { reason: 'ARCHIVE_UNSAFE', stage: 'archive' } },
      },
    };
    const entries = [
      { scan: first, status },
      { scan: { ...first }, status },
      {
        scan: second,
        status: {
          ...second,
          perCheck: { secret: { ...failed, failureDetail: detail } },
        },
      },
    ];
    const groups = groupScanFailures(entries);
    expect(groups.map(({ title, stage, scans }) => [title, stage, scans])).toEqual([
      ['Образ превысил ограничения проверки', 'Распаковка файлов', [first, second]],
      ['Образ превысил ограничения проверки', 'Загрузка образа', [first]],
      ['Распаковка остановлена', 'Распаковка файлов', [first]],
    ]);
    const keys = groups.map((group) => group.key);
    expect(new Set(keys).size).toBe(3);
    expect(groupScanFailures([...entries].reverse()).map((group) => group.key)).toEqual(keys);
  });

  it('prefers the specific reason over errorCode per check and keeps other confirmed causes', () => {
    const status: ScanStatus = {
      ...first,
      state: 'partial',
      stage: 'scan',
      perCheck: {
        secret: { ...failed, failureDetail: detail },
        sbom: { ...failed, check: 'sbom', reason: 'DB_UNAVAILABLE' },
        vuln: { ...failed, check: 'vuln', errorCode: 'SCAN_TIMEOUT' },
        config: { ...failed, check: 'config', outcome: 'skipped', reason: 'CHECK_DISABLED' },
      },
    };
    expect(groupScanFailures([{ scan: first, status }]).map(({ title, stage }) => [title, stage])).toEqual([
      ['База уязвимостей недоступна', null],
      ['Образ превысил ограничения проверки', 'Распаковка файлов'],
      ['Превышено время выполнения проверки', null],
      ['Проверка не была включена', null],
    ]);
  });

  it('separates unreadable status from an unspecified cause and never uses stale summary evidence', () => {
    const scan = { ...first, perCheck: { secret: { ...failed, failureDetail: detail } } };
    const groups = groupScanFailures([
      { scan, status: null },
      { scan: second, status: { ...second, stage: 'inspection' } },
      {
        scan: first,
        status: {
          ...first,
          state: 'partial',
          perCheck: {
            vuln: null,
            sbom: { ...failed, check: 'sbom', errorCode: 'untrusted text' },
            secret: { ...failed, outcome: 'checked' },
          },
        },
      },
    ]);
    expect(groups.map(({ title, stage, scans }) => [title, stage, scans])).toEqual([
      ['Причина не указана', null, [second, first]],
      ['Не удалось прочитать статус проверки', null, [scan]],
    ]);
  });

  it('does not invent a cause for a missing check alongside a confirmed failure', () => {
    const status: ScanStatus = {
      ...first,
      checks: ['secret', 'sbom', 'vuln'],
      perCheck: { secret: failed, vuln: null },
    };
    expect(groupScanFailures([{ scan: first, status }])).toEqual([
      { key: 'code:SCAN_FAILED', title: 'Не удалось выполнить проверку', stage: null, scans: [first] },
    ]);
  });

  it.each(['queued', 'running', 'cancelling', 'cancelled', 'completed'] as const)(
    'ignores a current %s status even if the summary says failed',
    (state) => {
      expect(groupScanFailures([{ scan: first, status: { scanId: first.scanId, state } }])).toEqual([]);
    },
  );
});
