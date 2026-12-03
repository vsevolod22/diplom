import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { InlineStatus } from '@/shared/ui/InlineStatus';
import { Skeleton } from '@/shared/ui/scan-primitives';

const summaryPhases = {
  context: 'Проверяем доступность разбора',
  recovery: 'Ищем сохранённый разбор',
  waiting: 'Ожидаем начала разбора',
  generation: 'Модель готовит рекомендации',
  verification: 'Проверяем источники и готовим результат',
} as const;
export type SummaryPhase = keyof typeof summaryPhases;

export function SummaryProgress({ phase, lookup }: { phase: SummaryPhase; lookup: boolean }) {
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(
      () => setSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000))),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return (
    <div className="scan-summary-progress" data-phase={phase} data-lookup={lookup || undefined}>
      {lookup ? (
        <div className="grid gap-3" aria-hidden="true" data-summary-loading="">
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-3 w-full max-w-lg" />
          <Skeleton className="h-3 w-3/4 max-w-sm" />
        </div>
      ) : null}
      <InlineStatus className={lookup ? 'sr-only' : undefined}>
        {!lookup ? (
          <span className="scan-summary-progress__indicator" aria-hidden="true">
            <Activity size={18} />
          </span>
        ) : null}
        <span>
          <span className="sr-only">Готовим разбор… </span>
          {summaryPhases[phase]}
        </span>
      </InlineStatus>
      <progress aria-label="Подготовка ИИ-отчёта" />
      {!lookup ? (
        <small>
          Точный процент пока неизвестен. Исходные находки доступны в разделе «Находки и исправления».
        </small>
      ) : null}
      {seconds >= 10 ? <small className="scan-summary-progress__elapsed">Ожидание: {seconds} с</small> : null}
    </div>
  );
}
