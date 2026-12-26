import type { AnalystReview } from '@/shared/api/scans/analystReview';
import { decisionLabels } from '../model/reviewText';

const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
});

type Props = {
  id: string;
  history: AnalystReview['history'];
  confirmed: boolean;
};

export function ReviewHistory({ id, history, confirmed }: Props) {
  return (
    <div>
      <p id={`${id}-history`}>{confirmed ? 'История решений' : 'Последняя загруженная история решений'}</p>
      <ol aria-labelledby={`${id}-history`}>
        {history.map((entry) => (
          <li key={entry.revision}>
            <strong>{decisionLabels[entry.decision]}</strong> ·{' '}
            <time dateTime={new Date(entry.recordedAt).toISOString()}>
              {timeFormat.format(entry.recordedAt)} UTC
            </time>
            <p className="finding-analyst-review__reason">{entry.reason}</p>
            <p>
              Пересмотр: <time dateTime={entry.reviewOn}>{entry.reviewOn}</time> (UTC)
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
