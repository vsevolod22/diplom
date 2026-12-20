import { presentImageFailure, type ImageFailureDetail } from '@/shared/api/scans/imageFailure';
import type { ScanCoverage } from '@/shared/api/scans/scanTransport';
import { scanReasonLabel } from '../scanProgressPresentation';

export const coverageLabels: Record<ScanCoverage['status'], string> = {
  checked: 'Выполнено',
  failed: 'Сбой · не проверено',
  unsupported: 'Не поддерживается',
  not_authorized: 'Нет разрешения',
  skipped: 'Пропущено',
};

export const vulnerabilityCoverageLabels = {
  os: 'Системные пакеты',
  node: 'Пакеты приложения (Node/npm)',
} as const;

export function reportCheckReason(reason?: string | null, detail?: ImageFailureDetail) {
  if (detail) {
    return { code: detail.reason, label: presentImageFailure(detail).title };
  }

  if (!reason) {
    return null;
  }

  const label = scanReasonLabel(reason);

  return label === reason ? null : { code: reason, label };
}

export function vulnerabilityCoverageText(
  result?: { outcome: 'checked' } | { outcome: 'unsupported'; reason: string } | null,
) {
  if (!result) {
    return 'Покрытие неизвестно.';
  }

  if (result.outcome === 'checked') {
    return 'Выполнено.';
  }

  if (result.reason === 'NODE_INVENTORY_UNKNOWN') {
    return 'Состав пакетов Node.js не определён. Отчёт не подтверждает, что таких пакетов в образе нет.';
  }

  if (result.reason === 'NODE_INVENTORY_ABSENT') {
    return 'Сведения о пакетах Node.js отсутствуют. Отчёт не подтверждает проверку этих пакетов.';
  }

  return `${reportCheckReason(result.reason)?.label ?? 'Не поддерживается'}.`;
}
