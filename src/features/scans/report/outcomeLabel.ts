export function coverageLabel(
  coverage?: { outcome: string; reason?: string; errorCode?: string | null } | null,
) {
  if (!coverage) {
    return 'Неизвестно';
  }

  if (coverage.outcome === 'checked') {
    return 'Проверено';
  }

  const labels: Record<string, string> = {
    failed: 'Не выполнено',
    unsupported: 'Не поддерживается',
    skipped: 'Пропущено',
    not_authorized: 'Нет доступа',
  };
  const state = labels[coverage.outcome] ?? 'Неизвестно';
  const detail = coverage.reason ?? coverage.errorCode;

  return detail ? `${state} (${detail})` : state;
}
