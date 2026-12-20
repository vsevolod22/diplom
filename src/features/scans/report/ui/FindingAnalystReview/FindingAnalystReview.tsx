import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { vulnerabilityReportAccessLost } from '@/features/saved-report';
import type {
  AnalystReview,
  AnalystReviewCommand,
  AnalystReviewTransport,
} from '@/shared/api/scans/analystReview';
import { Button } from '@/shared/ui/actions/Button';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import './finding-analyst-review.css';

type Props = {
  scanId: string;
  findingId: string;
  digest: string;
  platform: string;
  checkedAt: string;
  snapshotKey: string;
  transport: AnalystReviewTransport;
};
type Draft = Pick<AnalystReviewCommand, 'decision' | 'reason' | 'reviewOn'>;
type Phase =
  | 'idle'
  | 'reading'
  | 'ready'
  | 'saving'
  | 'saved'
  | 'conflict'
  | 'limit'
  | 'access-lost'
  | 'disabled'
  | 'mismatch'
  | 'read-error'
  | 'save-unconfirmed';
type View = {
  phase: Phase;
  review: AnalystReview | null;
  serverAtReceipt: number;
  receivedAt: number;
  capped: boolean;
};

const emptyDraft: Draft = { decision: 'track', reason: '', reviewOn: '' };
const initialView: View = { phase: 'idle', review: null, serverAtReceipt: 0, receivedAt: 0, capped: false };
const UTC_DAY_MS = 86_400_000;
const MAX_REVISION = 20;
const MAX_REASON_BYTES = 1024;
const utf8 = new TextEncoder();
const limitMessage = 'Достигнут лимит истории (20 решений). Сохранение отключено.';
const decisionLabels = { track: 'Отслеживать', exception: 'Временное исключение' } as const;
const decisionOptions = [
  { value: 'track', label: decisionLabels.track },
  { value: 'exception', label: decisionLabels.exception },
];
const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
});

function serverNow(evaluatedAt: number, receivedAt: number) {
  // Use elapsed time, not the user's wall clock or timezone.
  return evaluatedAt + Math.max(0, performance.now() - receivedAt);
}

function utcMidnight(timestamp: number) {
  return Math.floor(timestamp / UTC_DAY_MS) * UTC_DAY_MS;
}

function utcDateAfter(day: number, days: number) {
  return new Date(day + days * UTC_DAY_MS).toISOString().slice(0, 10);
}

function validReviewDate(value: string, min: string, max: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < min || value > max) {
    return false;
  }

  const midnight = Date.parse(`${value}T00:00:00Z`);

  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === value;
}

function matchesTarget(target: AnalystReview['target'], expected: Props) {
  return (
    target.scanId === expected.scanId &&
    target.findingId === expected.findingId &&
    target.digest === expected.digest &&
    target.platform === expected.platform &&
    target.checkedAt === expected.checkedAt &&
    target.snapshotKey === expected.snapshotKey
  );
}

function failurePhase(error: unknown, writing: boolean): Phase {
  if (vulnerabilityReportAccessLost(error)) {
    return 'access-lost';
  }

  if (typeof error === 'object' && error !== null) {
    const status = 'status' in error ? error.status : 'httpStatus' in error ? error.httpStatus : undefined;

    if (status === 401 || status === 403 || status === 404) {
      return 'access-lost';
    }

    if (status === 503) {
      return 'disabled';
    }

    if (status === 409) {
      return 'code' in error && error.code === 'ANALYST_REVIEW_LIMIT' ? 'limit' : 'conflict';
    }
  }

  return writing ? 'save-unconfirmed' : 'read-error';
}

function reviewStatus(review: AnalystReview | null, day: number) {
  if (!review) {
    return null;
  }

  const entry = review.history.at(-1);

  if (review.state === 'due' || (entry && entry.reviewOn <= utcDateAfter(day, 0))) {
    return 'Срок пересмотра наступил.';
  }

  if (review.state === 'unreviewed') {
    return 'Решение ещё не принято.';
  }

  return entry?.decision === 'exception' ? 'Действует временное исключение.' : 'Находка отслеживается.';
}

function statusMessage({ phase, review, capped }: View, day: number) {
  const status = reviewStatus(review, day);
  const readyMessage = [status, capped ? limitMessage : null].filter(Boolean).join(' ');
  switch (phase) {
    case 'idle':
      return null;
    case 'reading':
      return 'Загружаем историю решений…';
    case 'saving':
      return 'Сохраняем решение…';
    case 'saved':
      return `Решение сохранено. ${readyMessage}`;
    case 'ready':
      return readyMessage;
    case 'limit':
      return limitMessage;
    case 'access-lost':
      return 'Находка или доступ к решению недоступны. История и черновик очищены.';
    case 'conflict':
      return 'Конфликт версий. Обновите историю и проверьте последнее решение перед отправкой.';
    case 'disabled':
      return 'Решения аналитика сейчас недоступны. Сохранение отключено. Исходная находка остаётся в отчёте.';
    case 'mismatch':
      return 'Ответ не соответствует снимку находки или его версии. Обновите историю перед сохранением.';
    case 'read-error':
      return 'Не удалось загрузить историю. Попробуйте обновить её.';
    case 'save-unconfirmed':
      return 'Сохранение не подтверждено. Обновите историю перед новой отправкой.';
  }
}

export function FindingAnalystReview(props: Props) {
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

function ReviewPanel(props: Props) {
  const { scanId, findingId, snapshotKey, transport } = props;
  const id = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const refreshRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [validated, setValidated] = useState(false);
  const [view, setView] = useState(initialView);
  const [day, setDay] = useState(0);
  const latest = useRef(initialView);
  const request = useRef<{ controller: AbortController; onClose: View } | null>(null);

  useLayoutEffect(() => () => request.current?.controller.abort(), []);

  function publish(next: View) {
    latest.current = next;
    setView(next);
  }

  function cancelOnClose() {
    const pending = request.current;

    if (!pending) {
      return;
    }

    request.current = null;
    pending.controller.abort();
    publish(pending.onClose);
  }

  async function run(payload?: AnalystReviewCommand) {
    if (!details.current?.open || request.current) {
      return;
    }

    const previous = latest.current;
    const requestedAt = performance.now();
    const controller = new AbortController();
    request.current = {
      controller,
      // An aborted save might have reached the server; verify by reading, never by replaying it.
      onClose: payload ? { ...previous, phase: 'save-unconfirmed' } : previous,
    };
    publish({ ...previous, phase: payload ? 'saving' : 'reading' });
    const { signal } = controller;

    function canPublish() {
      if (signal.aborted) {
        return false;
      }

      if (details.current?.open) {
        return true;
      }

      cancelOnClose();

      return false;
    }

    try {
      const next = payload
        ? await transport.save(scanId, findingId, payload, signal)
        : await transport.read(scanId, findingId, signal);

      if (!canPublish()) {
        return;
      }

      if (
        !matchesTarget(next.target, props) ||
        (previous.review && next.revision < previous.review.revision) ||
        (payload && next.revision !== payload.expectedRevision + 1)
      ) {
        publish({ ...previous, phase: 'mismatch' });

        return;
      }

      if (payload) {
        setDraft(emptyDraft);
        setValidated(false);
      }

      // Count the full round trip conservatively: even the first response may cross UTC midnight in transit.
      const receivedAt = performance.now();
      const upperBound = next.evaluatedAt + Math.max(0, receivedAt - requestedAt);
      const serverAtReceipt = previous.review
        ? Math.max(upperBound, serverNow(previous.serverAtReceipt, previous.receivedAt))
        : upperBound;
      setDay(utcMidnight(serverAtReceipt));
      publish({
        phase: payload ? 'saved' : 'ready',
        review: next,
        serverAtReceipt,
        receivedAt,
        capped: previous.capped || next.revision >= MAX_REVISION,
      });
    } catch (error) {
      if (signal.aborted) {
        return;
      }

      const phase = failurePhase(error, payload !== undefined);

      if (phase === 'access-lost' || phase === 'disabled') {
        if (details.current?.open && formRef.current?.contains(document.activeElement)) {
          refreshRef.current?.focus({ preventScroll: true });
        }

        if (phase === 'access-lost') {
          setDraft(emptyDraft);
          setValidated(false);
        }

        publish({ ...initialView, phase });
      } else if (canPublish()) {
        publish({ ...previous, phase, capped: previous.capped || phase === 'limit' });
      }
    } finally {
      if (request.current?.controller === controller) {
        request.current = null;
      }
    }
  }

  const { phase, review, serverAtReceipt, receivedAt, capped } = view;
  useEffect(() => {
    if (!open || !review) {
      return;
    }

    let timer: ReturnType<typeof setTimeout>;
    function updateDay() {
      const now = serverNow(serverAtReceipt, receivedAt);
      const midnight = utcMidnight(now);
      setDay(midnight);
      timer = setTimeout(updateDay, Math.ceil(midnight + UTC_DAY_MS - now));
    }

    updateDay();

    return () => clearTimeout(timer);
  }, [open, review, serverAtReceipt, receivedAt]);

  const busy = phase === 'reading' || phase === 'saving';
  const confirmed = phase === 'ready' || phase === 'saved';
  const trackOnly = review?.revision === MAX_REVISION - 1;
  const canSave = confirmed && !capped && (!trackOnly || draft.decision === 'track');
  const fieldsLocked = phase === 'saving' || capped;
  const minDate = utcDateAfter(day, 1);
  const maxDate = utcDateAfter(day, 90);
  const reason = draft.reason.trim();
  const reasonLength = [...reason].length;
  const reasonError =
    reasonLength < 5 || reasonLength > 500
      ? 'Укажите причину длиной от 5 до 500 символов.'
      : utf8.encode(reason).length > MAX_REASON_BYTES
        ? 'Сократите текст: эмодзи и некоторые другие символы занимают больше места.'
        : /[\p{Cc}\p{Cs}]/u.test(reason.replaceAll('\n', ''))
          ? 'Удалите из причины управляющие символы, например табуляцию.'
          : null;
  const dateInvalid = !validReviewDate(draft.reviewOn, minDate, maxDate);
  const showReasonError = validated && reasonError !== null;
  const showDateError = validated && dateInvalid;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!review || !canSave || latest.current !== view || request.current || !details.current?.open) {
      return;
    }

    // A throttled midnight timer must not allow a now-expired date to be sent.
    const today = utcMidnight(serverNow(serverAtReceipt, receivedAt));
    setDay(today);

    if (reasonError || !validReviewDate(draft.reviewOn, utcDateAfter(today, 1), utcDateAfter(today, 90))) {
      setValidated(true);
      (reasonError ? reasonInput : dateInput).current?.focus();

      return;
    }

    void run({ ...draft, reason, snapshotKey, expectedRevision: review.revision });
  }

  return (
    <details
      className="finding-analyst-review"
      ref={details}
      onToggle={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }

        const expanded = event.currentTarget.open;
        setOpen(expanded);

        if (!expanded) {
          cancelOnClose();
        }
        // A conflict or cancelled/uncertain write still requires the separate reload action.
        else if (
          !open &&
          latest.current.phase !== 'conflict' &&
          latest.current.phase !== 'save-unconfirmed'
        ) {
          void run();
        }
      }}
    >
      <summary>Решение аналитика</summary>
      {open ? (
        <div className="finding-analyst-review__body">
          <p>Исходная находка остаётся в отчёте. Новая сборка и сравнение не наследуют решение.</p>
          <InlineStatus id={`${id}-status`}>{statusMessage(view, day)}</InlineStatus>
          {review?.history.length ? (
            <div>
              <p id={`${id}-history`}>
                {confirmed ? 'История решений' : 'Последняя загруженная история решений'}
              </p>
              <ol aria-labelledby={`${id}-history`}>
                {review.history.map((entry) => (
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
          ) : null}
          {review ? (
            <form
              ref={formRef}
              className="finding-analyst-review__form"
              aria-label="Решение аналитика"
              autoComplete="off"
              noValidate
              onSubmit={submit}
            >
              <div className="finding-analyst-review__field">
                <label htmlFor={`${id}-decision`}>Решение</label>
                <ScanSelect
                  id={`${id}-decision`}
                  value={draft.decision}
                  options={
                    trackOnly
                      ? decisionOptions.map((option) => ({
                          ...option,
                          disabled: option.value === 'exception',
                        }))
                      : decisionOptions
                  }
                  disabled={fieldsLocked}
                  aria-describedby={trackOnly && !capped ? `${id}-last-slot` : undefined}
                  onValueChange={(decision) => {
                    if (decision === 'track' || decision === 'exception') {
                      setDraft({ ...draft, decision });
                    }
                  }}
                />
                {trackOnly && !capped ? (
                  <p id={`${id}-last-slot`}>Последняя запись доступна только для решения «Отслеживать».</p>
                ) : null}
              </div>
              <div className="finding-analyst-review__field">
                <label htmlFor={`${id}-reason`}>Причина</label>
                <textarea
                  ref={reasonInput}
                  id={`${id}-reason`}
                  rows={2}
                  required
                  readOnly={fieldsLocked}
                  value={draft.reason}
                  aria-invalid={showReasonError || undefined}
                  aria-describedby={`${id}-reason-hint${showReasonError ? ` ${id}-reason-error` : ''}`}
                  onChange={(event) => setDraft({ ...draft, reason: event.currentTarget.value })}
                />
                <p id={`${id}-reason-hint`}>
                  От 5 до 500 символов на русском или английском. Не вводите ключи и пароли.
                </p>
                {showReasonError ? (
                  <p id={`${id}-reason-error`} className="finding-analyst-review__error">
                    {reasonError}
                  </p>
                ) : null}
              </div>
              <div className="finding-analyst-review__field">
                <label htmlFor={`${id}-date`}>Дата пересмотра (UTC)</label>
                <input
                  ref={dateInput}
                  id={`${id}-date`}
                  type="date"
                  required
                  min={minDate}
                  max={maxDate}
                  readOnly={fieldsLocked}
                  value={draft.reviewOn}
                  aria-invalid={showDateError || undefined}
                  aria-describedby={`${id}-date-hint${showDateError ? ` ${id}-date-error` : ''}`}
                  onChange={(event) => setDraft({ ...draft, reviewOn: event.currentTarget.value })}
                />
                <p id={`${id}-date-hint`}>
                  Допустимо: с {minDate} по {maxDate} (UTC).
                </p>
                {showDateError ? (
                  <p id={`${id}-date-error`} className="finding-analyst-review__error">
                    Выберите дату в указанном диапазоне.
                  </p>
                ) : null}
              </div>
              <Button
                type="submit"
                variant="secondary"
                aria-disabled={!canSave || undefined}
                aria-describedby={`${id}-status`}
              >
                Сохранить решение
              </Button>
            </form>
          ) : null}
          <Button
            ref={refreshRef}
            type="button"
            variant="ghost"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) {
                void run();
              }
            }}
          >
            Обновить историю
          </Button>
        </div>
      ) : null}
    </details>
  );
}
