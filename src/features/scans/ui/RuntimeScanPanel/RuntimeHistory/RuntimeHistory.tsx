import type { RuntimeReport } from '../../../../../shared/api/scans/runtimeTransport';

type Props = {
  history: readonly RuntimeReport[];
  busy: boolean;
  onRefresh: () => void;
  onSelect: (id: string) => void;
  onNext: (() => void) | null;
};

export function RuntimeHistory({ history, busy, onRefresh, onSelect, onNext }: Props) {
  return (
    <>
      <h3>Отдельная runtime история</h3>
      <button type="button" disabled={busy} onClick={onRefresh}>
        Обновить историю / durable status
      </button>
      <ul>
        {history.map((r) => (
          <li key={r.captureId}>
            <button type="button" disabled={busy} onClick={() => onSelect(r.captureId)}>
              {r.createdAt} · {r.mode} · {r.state} · {r.target.context}
            </button>
          </li>
        ))}
      </ul>
      {onNext ? (
        <button type="button" disabled={busy} onClick={onNext}>
          Следующая runtime страница
        </button>
      ) : null}
    </>
  );
}
