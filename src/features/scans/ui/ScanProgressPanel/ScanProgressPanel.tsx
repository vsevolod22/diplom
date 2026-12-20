import { useEffect, useId, useRef } from 'react';
import { toast } from 'sonner';
import { isActiveScanState } from '@/features/scan-status/state';
import type { ScanCheck, ScanOutcome, ScanStatus } from '@/shared/api/scans/scanTransport';
import { formatScanTime } from '../../scanDisplay';
import {
  scanCheckLabels,
  scanCheckSnapshot,
  scanElapsedAt,
  scanExecutionLabel,
  scanProgressPresentation,
} from '../../scanProgressPresentation';
import { stateLabels } from '../../scanStateLabels';
import { ScanCheckFailure } from '../ScanCheckFailure/ScanCheckFailure';
import './ScanProgressPanel.css';
import './scan-progress-timeline.css';
import '../../scan-journey-motion.css';

type Props = { scan: ScanStatus; compact?: boolean; list?: boolean; observedAt?: number };

const outcomeLabels: Record<ScanOutcome, string> = {
  checked: 'Выполнено успешно',
  failed: 'Ошибка проверки',
  unsupported: 'Не поддерживается',
  skipped: 'Пропущено',
  not_authorized: 'Нет разрешения',
};

function progressHint(scan: ScanStatus) {
  if (scan.state === 'queued') {
    return 'Проверка начнётся, когда освободится сканер.';
  }

  if (scan.state === 'cancelling') {
    return 'Ждём подтверждения отмены от сервера.';
  }

  return null;
}

export function ScanProgressPanel({ scan, compact = false, list = false, observedAt }: Props) {
  const descriptionId = useId();
  const active = isActiveScanState(scan.state);
  const snapshot = scanCheckSnapshot(scan);
  const { percent, source, awaitingCompletion } = scanProgressPresentation(scan);
  const hint = progressHint(scan);
  const waitingForReport = awaitingCompletion && scan.state === 'running';
  const stageLabel = scan.state === 'queued' ? 'Ожидает запуска' : scanExecutionLabel(scan);
  const announced = useRef<{
    scanId: string;
    outcomes: Partial<Record<ScanCheck, ScanOutcome | null>>;
  } | null>(null);
  useEffect(() => {
    const entries = scanCheckSnapshot(scan).entries;
    const previous = announced.current;

    if (previous?.scanId === scan.scanId) {
      for (const { check, outcome } of entries) {
        if (outcome === 'checked' && previous.outcomes[check] === null) {
          toast.success(`Этап проверки завершён: ${scanCheckLabels[check]}.`, {
            id: `scan-stage:${scan.scanId}:${check}`,
          });
        }
      }
    }

    announced.current = {
      scanId: scan.scanId,
      outcomes: Object.fromEntries(entries.map(({ check, outcome }) => [check, outcome])),
    };
  }, [scan]);
  const waiting =
    active && scan.state === 'queued' && scan.createdAt && observedAt !== undefined
      ? scanElapsedAt(scan.createdAt, observedAt)
      : null;
  const percentText =
    source === 'completed'
      ? '100% — проверка завершена.'
      : awaitingCompletion
        ? 'Ожидаем завершения проверки.'
        : source === 'server'
          ? `Выполнено: ${percent}%.`
          : '';
  const terminalList = list && !active;
  const counts = terminalList
    ? 'Подробности в отчёте.'
    : snapshot.known
      ? `Получены исходы: ${snapshot.resolved} из ${snapshot.requested.length}. Успешно: ${snapshot.checked}.`
      : 'Результаты проверок пока недоступны.';
  const failed = snapshot.entries.filter(({ outcome }) => outcome === 'failed').length;
  const failureCount = failed > 0 && !terminalList ? `С ошибкой: ${failed}.` : '';

  return (
    <div
      className={`scan-progress-panel${compact ? ' scan-progress-panel--compact' : ''}`}
      role="group"
      aria-label={`Ход сканирования ${scan.scanId}`}
      data-state={scan.state}
      data-progress-source={source}
    >
      <p className="scan-progress-panel__stage">{waitingForReport ? percentText : stageLabel}</p>
      {active ? (
        <div className="scan-progress-panel__track" data-indeterminate={percent === null}>
          <progress
            className="scan-progress-panel__bar"
            max={100}
            value={percent ?? undefined}
            aria-label={`Прогресс сканирования ${scan.scanId}`}
            aria-describedby={descriptionId}
            aria-valuetext={[percentText, counts, failureCount].filter(Boolean).join(' ')}
          />
          {/* The native value stays authoritative; only its decorative mirror interpolates. */}
          <span className="scan-progress-panel__visual" aria-hidden="true">
            <span
              className="scan-progress-panel__fill"
              style={percent === null ? undefined : { transform: `scaleX(${percent / 100})` }}
            />
          </span>
        </div>
      ) : (
        <p className="scan-progress-panel__outcome">Итог скана: {stateLabels[scan.state]}</p>
      )}
      {percentText && !waitingForReport ? (
        <span className="scan-progress-panel__percent">{percentText}</span>
      ) : null}
      <div id={descriptionId} className="scan-progress-panel__description">
        <p>
          {counts}
          {failureCount ? ` ${failureCount}` : null}
        </p>
        {!terminalList && snapshot.entries.length > 0 ? (
          <ul className="scan-progress-timeline" aria-label="Результаты проверок" role="list">
            {snapshot.entries.map(({ check, outcome, result }) => {
              const current = scan.state === 'running' && scan.stage?.trim() === check && outcome === null;
              const stepStatus =
                outcome !== null
                  ? outcomeLabels[outcome]
                  : current
                    ? 'Текущая проверка'
                    : !snapshot.known
                      ? 'Нет данных'
                      : active
                        ? 'Ожидаем результат'
                        : 'Нет результата';

              return (
                <li
                  key={check}
                  className="scan-progress-panel__check scan-progress-timeline__step"
                  data-outcome={outcome ?? 'unknown'}
                  data-step-state={outcome === 'checked' ? 'done' : undefined}
                  aria-current={current ? 'step' : undefined}
                >
                  <div className="scan-progress-timeline__copy">
                    <span className="scan-progress-timeline__label">{scanCheckLabels[check]}</span>
                    <span className="scan-progress-timeline__status">{stepStatus}</span>
                    {outcome === 'failed' && !active ? (
                      <div className="scan-progress-timeline__detail">
                        <ScanCheckFailure
                          detail={result?.failureDetail}
                          reason={result?.reason ?? result?.errorCode}
                        />
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
        {hint ? <p>{hint}</p> : null}
        {active && !terminalList && scan.createdAt ? (
          <p className="scan-progress-panel__timing">
            {scan.state === 'queued' ? 'Поставлена в очередь' : 'Создана'}:{' '}
            <time dateTime={scan.createdAt}>{formatScanTime(scan.createdAt)}</time>.
          </p>
        ) : null}
        {waiting && !terminalList ? (
          <p className="scan-progress-panel__timing">
            Длительность ожидания: <time dateTime={waiting.dateTime}>{waiting.label}</time>.
          </p>
        ) : null}
        {!active && !terminalList ? <p>Смотрите результаты отдельных проверок.</p> : null}
      </div>
    </div>
  );
}
