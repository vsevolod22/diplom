import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { TextLoadingSkeleton } from '@/shared/ui/loading/TextLoadingSkeleton';

const summaryPhases = {
  context: 'Проверяем доступность разбора',
  recovery: 'Ищем сохранённый разбор',
  waiting: 'Ожидаем начала разбора',
  generation: 'Модель готовит рекомендации',
  verification: 'Проверяем источники',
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
          <TextLoadingSkeleton compact />
        </div>
      ) : null}
      <InlineStatus className={lookup ? 'sr-only' : undefined}>
        {!lookup ? (
          <span className="scan-summary-progress__indicator" aria-hidden="true">
            <Activity size={18} />
          </span>
        ) : null}
        <span>{summaryPhases[phase]}</span>
      </InlineStatus>
      <progress aria-label="Подготовка ИИ-отчёта" />
      {seconds >= 10 ? <small className="scan-summary-progress__elapsed">Ожидание: {seconds} с</small> : null}
    </div>
  );
}
