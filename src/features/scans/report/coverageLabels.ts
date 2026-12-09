import type { ScanCoverage } from '@/shared/api/scans/scanTransport';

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
