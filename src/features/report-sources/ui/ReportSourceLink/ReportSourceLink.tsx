import type { ReactNode } from 'react';
import {
  reportSourceTargets,
  type ReportSourceCategory,
  type ReportSourceNavigate,
} from '../../model/reportSourceNavigation';

const categoryLabels: Record<ReportSourceCategory, string> = {
  all: 'Находки и исправления',
  vuln: 'Уязвимости пакетов',
  secret: 'Возможные секреты',
  config: 'Настройки образа',
};

export function ReportSourceLink({
  category,
  onNavigate,
  disabled = false,
  children,
}: {
  category: ReportSourceCategory;
  onNavigate?: ReportSourceNavigate;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const label = children ?? `Открыть раздел «${categoryLabels[category]}»`;

  // Without the page's reveal handler a hidden category cannot be a reliable destination.
  if (disabled || !onNavigate) {
    return <span>{label} · переход сейчас недоступен</span>;
  }

  return (
    <a
      href={`#${reportSourceTargets[category]}`}
      onClick={(event) => {
        event.preventDefault();
        onNavigate(category);
      }}
    >
      {label}
    </a>
  );
}
