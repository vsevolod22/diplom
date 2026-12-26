import { expect, it, vi } from 'vitest';
import { prepareImageReport } from '@/features/report-pdf/model/imageReportDocument';
import { MAX_SAVED_REPORT_ROWS } from '@/features/saved-report';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { status } from './reportViewSynthetic';

function transport() {
  return {
    ...fixtureScanTransport,
    results: vi.fn<ScanTransport['results']>(),
    vuln: vi.fn<ScanTransport['vuln']>(),
  };
}

it.each([
  { count: null, reason: 'количество находок не подтверждено' },
  { count: MAX_SAVED_REPORT_ROWS + 1, reason: `лимит выгрузки — ${MAX_SAVED_REPORT_ROWS}` },
  { count: 0, reason: null },
])('decides whether to omit PDF rows before requesting them (count=$count)', async ({ count, reason }) => {
  const scan = structuredClone(status);
  const { secret, vuln } = scan.perCheck ?? {};

  if (!secret || !vuln) {
    throw new Error('Expected both checks in the saved report');
  }

  secret.findingCount = count;
  vuln.findingCount = count;
  const api = transport();
  const pdf = await prepareImageReport(scan, api, false, new AbortController().signal);
  expect(api.results).not.toHaveBeenCalled();
  expect(api.vuln).not.toHaveBeenCalled();
  expect(pdf.omittedSections).toEqual(reason ? ['Уязвимости пакетов', 'Возможные секреты'] : []);

  for (const label of ['Поиск секретов', 'Уязвимости']) {
    const row = pdf.coverage.find((item) => item.label === label);
    expect(row?.tone).toBe(reason ? 'warning' : 'ok');
    expect(row?.result).toContain(reason ?? 'Находок в проверенной области: 0');
  }
});

it('cancels the whole PDF when a second read loses access after a transient failure', async () => {
  const api = transport();
  const denial = new ScanAccessError(403);
  api.vuln.mockRejectedValue(new Error('offline'));
  api.results.mockRejectedValue(denial);

  await expect(prepareImageReport(status, api, false, new AbortController().signal)).rejects.toBe(denial);
  expect(api.vuln).toHaveBeenCalledOnce();
  expect(api.results).toHaveBeenCalledOnce();
});
