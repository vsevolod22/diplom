import { Button } from '@/shared/ui/actions/Button';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { decisionLabels } from '../model/reviewText';
import type { ReviewFormState } from '../model/useReviewPanel';

const decisionOptions = [
  { value: 'track', label: decisionLabels.track },
  { value: 'exception', label: decisionLabels.exception },
];

export function ReviewForm({ id, form }: { id: string; form: ReviewFormState }) {
  const {
    draft,
    setDraft,
    formRef,
    reasonInput,
    dateInput,
    submit,
    fieldsLocked,
    trackOnly,
    capped,
    canSave,
    dateRange,
    showDateError,
    reasonError,
  } = form;
  const showLastSlot = trackOnly && !capped;
  const showReasonError = reasonError !== null;

  return (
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
          aria-describedby={showLastSlot ? `${id}-last-slot` : undefined}
          onValueChange={(decision) => {
            if (decision === 'track' || decision === 'exception') {
              setDraft({ ...draft, decision });
            }
          }}
        />
        {showLastSlot ? (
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
          min={dateRange.min}
          max={dateRange.max}
          readOnly={fieldsLocked}
          value={draft.reviewOn}
          aria-invalid={showDateError || undefined}
          aria-describedby={`${id}-date-hint${showDateError ? ` ${id}-date-error` : ''}`}
          onChange={(event) => setDraft({ ...draft, reviewOn: event.currentTarget.value })}
        />
        <p id={`${id}-date-hint`}>
          Допустимо: с {dateRange.min} по {dateRange.max} (UTC).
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
  );
}
