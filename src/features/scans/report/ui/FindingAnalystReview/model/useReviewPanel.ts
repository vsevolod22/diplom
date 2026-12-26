import { useRef, useState, type FormEvent } from 'react';
import type { AnalystReviewCommand } from '@/shared/api/scans/analystReview';
import { reviewDateRange, serverNow, utcMidnight, validReviewDate } from './reviewDates';
import { MAX_REVISION, type ReviewScope } from './reviewState';
import { useReviewSession } from './useReviewSession';

type Draft = Pick<AnalystReviewCommand, 'decision' | 'reason' | 'reviewOn'>;

const emptyDraft: Draft = { decision: 'track', reason: '', reviewOn: '' };
const MAX_REASON_BYTES = 1024;
const utf8 = new TextEncoder();

function validateReason(reason: string) {
  const length = [...reason].length;

  if (length < 5 || length > 500) {
    return 'Укажите причину длиной от 5 до 500 символов.';
  }

  if (utf8.encode(reason).length > MAX_REASON_BYTES) {
    return 'Сократите текст: эмодзи и некоторые другие символы занимают больше места.';
  }

  if (/[\p{Cc}\p{Cs}]/u.test(reason.replaceAll('\n', ''))) {
    return 'Удалите из причины управляющие символы, например табуляцию.';
  }

  return null;
}

export function useReviewPanel(props: ReviewScope) {
  const { snapshotKey } = props;
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);

  const [draft, setDraft] = useState(emptyDraft);
  const [validated, setValidated] = useState(false);

  function resetDraft() {
    setDraft(emptyDraft);
    setValidated(false);
  }

  const { panel, setDay, formRef, isCurrentAndOpen, save } = useReviewSession(props, resetDraft);
  const { phase, review, serverAtReceipt, receivedAt, capped } = panel.view;

  const trackOnly = review?.revision === MAX_REVISION - 1;
  const canSave = panel.confirmed && !capped && (!trackOnly || draft.decision === 'track');
  const fieldsLocked = phase === 'saving' || capped;
  const dateRange = reviewDateRange(panel.day);
  const reason = draft.reason.trim();
  const reasonError = validateReason(reason);
  const dateInvalid = !validReviewDate(draft.reviewOn, dateRange);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!review || !canSave || !isCurrentAndOpen()) {
      return;
    }

    // A throttled midnight timer must not allow a now-expired date to be sent.
    const today = utcMidnight(serverNow(serverAtReceipt, receivedAt));
    setDay(today);

    if (reasonError || !validReviewDate(draft.reviewOn, reviewDateRange(today))) {
      setValidated(true);
      (reasonError ? reasonInput : dateInput).current?.focus();

      return;
    }

    save({ ...draft, reason, snapshotKey, expectedRevision: review.revision });
  }

  return {
    panel,
    form: {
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
      showDateError: validated && dateInvalid,
      reasonError: validated ? reasonError : null,
    },
  };
}

export type ReviewFormState = ReturnType<typeof useReviewPanel>['form'];
