import type { VulnReportQuery } from '@/shared/api/scans/reportView';

export const SORT_LABELS: Record<string, string> = {
  'severity:desc': 'Сначала критические',
  'severity:asc': 'Сначала низкие',
  'name:asc': 'Имя: А → Я',
  'name:desc': 'Имя: Я → А',
  'ecosystem:asc': 'Экосистема: А → Я',
  'ecosystem:desc': 'Экосистема: Я → А',
  'ruleId:asc': 'Правило: А → Я',
  'ruleId:desc': 'Правило: Я → А',
  'line:asc': 'Строка: по возрастанию',
  'line:desc': 'Строка: по убыванию',
};

export const SEVERITY_LABELS = {
  UNKNOWN: 'Не определён',
  LOW: 'Низкий',
  MEDIUM: 'Средний',
  HIGH: 'Высокий',
  CRITICAL: 'Критический',
};

export function severityFilterLabel(levels: VulnReportQuery['severity']) {
  if (!levels?.length) {
    return '';
  }

  if (levels.length === 2 && levels.includes('HIGH') && levels.includes('CRITICAL')) {
    return 'Высокие и критические';
  }

  return levels
    .map((level) => (level === 'UNKNOWN' ? 'Опасность неизвестна' : SEVERITY_LABELS[level]))
    .join(', ');
}
