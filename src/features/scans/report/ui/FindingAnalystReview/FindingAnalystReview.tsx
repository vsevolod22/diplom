import { useId, useState } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { ReviewForm } from './ReviewForm/ReviewForm';
import { ReviewHistory } from './ReviewHistory/ReviewHistory';
import type { ReviewScope } from './model/reviewState';
import { statusMessage } from './model/reviewText';
import { useReviewPanel } from './model/useReviewPanel';
import './finding-analyst-review.css';

export function FindingAnalystReview(props: ReviewScope) {
  const [connection, setConnection] = useState({ transport: props.transport, version: 0 });

  if (connection.transport !== props.transport) {
    setConnection({ transport: props.transport, version: connection.version + 1 });
  }

  const { scanId, findingId, digest, platform, checkedAt, snapshotKey } = props;

  return (
    <ReviewPanel
      key={JSON.stringify([scanId, findingId, digest, platform, checkedAt, snapshotKey, connection.version])}
      {...props}
    />
  );
}

function ReviewPanel(props: ReviewScope) {
  const id = useId();

  const { panel, form } = useReviewPanel(props);
  const { details, open, onToggle, view, day, busy, confirmed, refresh, refreshRef } = panel;
  const { review } = view;

  return (
    <details className="finding-analyst-review" ref={details} onToggle={onToggle}>
      <summary>Решение аналитика</summary>
      {open ? (
        <div className="finding-analyst-review__body">
          <p>Исходная находка остаётся в отчёте. Новая сборка и сравнение не наследуют решение.</p>
          <InlineStatus id={`${id}-status`}>{statusMessage(view, day)}</InlineStatus>
          {review?.history.length ? (
            <ReviewHistory id={id} history={review.history} confirmed={confirmed} />
          ) : null}
          {review ? <ReviewForm id={id} form={form} /> : null}
          <Button
            ref={refreshRef}
            type="button"
            variant="ghost"
            aria-disabled={busy || undefined}
            onClick={refresh}
          >
            Обновить историю
          </Button>
        </div>
      ) : null}
    </details>
  );
}
