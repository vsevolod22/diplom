import type { ArchiveCheck, CheckId } from '@/shared/api/scans/archiveTransport';

export const names: Record<CheckId, string> = {
  user: 'Пользователь образа',
  packages: 'Инструменты разработки',
  permissions: 'Права доступа',
  base: 'Поддержка базовой ОС',
  secrets: 'Ключи и файлы',
  healthcheck: 'HEALTHCHECK',
  layers: 'Эффективность слоёв',
  policy: 'Политика безопасности',
  trivy: 'Trivy',
  grype: 'Grype',
  syft: 'Syft',
  hadolint: 'Hadolint',
  dockle: 'Dockle',
  clamav: 'ClamAV',
  cosign: 'Cosign',
  conftest: 'OPA / Conftest',
};

const tools = new Set<CheckId>([
  'trivy',
  'syft',
  'grype',
  'cosign',
  'hadolint',
  'dockle',
  'clamav',
  'conftest',
]);

export function groupChecks(checks: ArchiveCheck[], findingsOnly: boolean) {
  const alerts = checks.filter((row) => row.state === 'findings' || row.findings.length > 0);
  const rows = findingsOnly ? alerts : checks;

  return {
    alertCount: alerts.length,
    hasRows: rows.length > 0,
    image: rows.filter((check) => !tools.has(check.id)),
    scanners: rows.filter((check) => tools.has(check.id)),
  };
}

const bytes = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export const formatSize = (value: number) =>
  value < 1024
    ? `${value} Б`
    : value < 1024 ** 2
      ? `${bytes.format(value / 1024)} КиБ`
      : `${bytes.format(value / 1024 ** 2)} МиБ`;
