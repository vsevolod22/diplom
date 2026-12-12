import { useId } from 'react';
import { isActiveScanState } from '@/features/scan-status/state';
import type { ScanOutcome, ScanStatus } from '@/shared/api/scans/scanTransport';
import {
  scanCheckLabels,
  scanCheckSnapshot,
  scanExecutionLabel,
  scanProgressPresentation,
} from '../../scanProgressPresentation';
import { stateLabels } from '../../scanStateLabels';
import { ScanCheckFailure } from '../ScanCheckFailure/ScanCheckFailure';
import './ScanProgressPanel.css';
import './scan-progress-timeline.css';
import '../../scan-journey-motion.css';

type Props = { scan: ScanStatus; compact?: boolean; list?: boolean };

const outcomeLabels: Record<ScanOutcome, string> = {
  checked: 'Выполнено',
  failed: 'Ошибка проверки',
  unsupported: 'Не поддерживается',
  skipped: 'Пропущено',
  not_authorized: 'Нет разрешения',
};

function progressHint(scan: ScanStatus, awaitingCompletion: boolean) {
  if (scan.state === 'queued') return 'Проверка начнётся, когда освободится сканер.';
  if (scan.state === 'cancelling') return 'Ждём подтверждения отмены от сервера.';
  if (awaitingCompletion) return 'Ждём итоговый статус от сервера.';
  if (scan.state === 'running') return 'Результаты появляются по мере сохранения отдельных проверок.';
  return null;
}

export function ScanProgressPanel({ scan, compact = false, list = false }: Props) {
  const descriptionId = useId();
  const active = isActiveScanState(scan.state);
  const snapshot = scanCheckSnapshot(scan);
  const { percent, source, awaitingCompletion } = scanProgressPresentation(scan);
  const hint = progressHint(scan, awaitingCompletion);
  const percentText =
    source === 'completed'
      ? '100% — проверка завершена.'
      : awaitingCompletion
        ? 'Ожидаем завершения проверки.'
        : source === 'server'
          ? `Выполнено: ${percent}%.`
          : active
            ? 'Процент выполнения пока неизвестен.'
            : '';
  const terminalList = list && !active;
  const counts = terminalList
    ? 'Подробности в отчёте.'
    : snapshot.known
      ? `Получены результаты: ${snapshot.resolved} из ${snapshot.requested.length}. Выполнено проверок: ${snapshot.checked}.`
      : 'Результаты проверок пока недоступны.';

  return (
    <div
      className={`scan-progress-panel${compact ? ' scan-progress-panel--compact' : ''}`}
      role="group"
      aria-label={`Ход сканирования ${scan.scanId}`}
      data-state={scan.state}
      data-progress-source={source}
    >
      <p className="scan-progress-panel__stage">{scanExecutionLabel(scan)}</p>
      {active ? (
        <div className="scan-progress-panel__track" data-indeterminate={percent === null}>
          <progress
            className="scan-progress-panel__bar"
            max={100}
            value={percent ?? undefined}
            aria-label={`Прогресс сканирования ${scan.scanId}`}
            aria-describedby={descriptionId}
            aria-valuetext={`${percentText} ${counts}`}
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
      {percentText ? <span className="scan-progress-panel__percent">{percentText}</span> : null}
      <div id={descriptionId} className="scan-progress-panel__description">
        <p>{counts}</p>
        {!terminalList && snapshot.entries.length > 0 ? (
          <ul className="scan-progress-timeline" aria-label="Результаты проверок" role="list">
            {snapshot.entries.map(({ check, outcome, result }) => {
              const current = scan.state === 'running' && scan.stage?.trim() === check && outcome === null;
              const stepStatus = outcome !== null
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
                    {outcome === 'failed' ? (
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
        {!terminalList ? (
          <p>{active ? 'Оставшееся время пока неизвестно.' : 'Смотрите результаты отдельных проверок.'}</p>
        ) : null}
      </div>
    </div>
  );
}
