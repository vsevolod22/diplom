import type { AdviceLink, FindingAdvice } from '@/features/scans/report/model/findingAdvice';

export type ReportDocument = {
  filename: string;
  omittedSections?: string[];
  title: string;
  label: string;
  target: string;
  targetLink?: AdviceLink;
  facts: Array<{ label: string; value: string }>;
  coverage: Array<{ label: string; result: string; tone: 'ok' | 'warning' | 'neutral' }>;
  plan: string[];
  findings: Array<{ title: string; rows: FindingAdvice[] }>;
  notes: string[];
};

export function checkedCoverage(
  label: string,
  count: number | null | undefined,
  inventoryLabel?: 'Пакетов' | 'Записей в lock-файлах',
  omission?: string,
): ReportDocument['coverage'][number] {
  const result =
    count == null
      ? 'Выполнено, количество неизвестно'
      : `${inventoryLabel ?? 'Находок в проверенной области'}: ${count}`;

  return {
    label,
    result: omission ? `${result}. ${omission}` : result,
    tone: count == null || omission || (!inventoryLabel && count > 0) ? 'warning' : 'ok',
  };
}
