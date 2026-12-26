import { useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { AnalystReviewCommand } from '@/shared/api/scans/analystReview';
import { receiptTime, utcMidnight, useReviewMidnight } from './reviewDates';
import {
  acceptsReview,
  failurePhase,
  initialView,
  MAX_REVISION,
  type ReviewScope,
  type View,
} from './reviewState';

export function useReviewSession(props: ReviewScope, resetDraft: () => void) {
  const { scanId, findingId, transport } = props;
  const details = useRef<HTMLDetailsElement>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const refreshRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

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

      if (!acceptsReview(next, props, previous.review, payload?.expectedRevision)) {
        publish({ ...previous, phase: 'mismatch' });

        return;
      }

      if (payload) {
        resetDraft();
      }

      const { serverAtReceipt, receivedAt } = receiptTime(next.evaluatedAt, requestedAt, previous);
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
          resetDraft();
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

  useReviewMidnight(open, view, setDay);

  function onToggle(event: SyntheticEvent<HTMLDetailsElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }

    const expanded = event.currentTarget.open;
    setOpen(expanded);

    if (!expanded) {
      cancelOnClose();
    }
    // A conflict or cancelled/uncertain write still requires the separate reload action.
    else if (!open && latest.current.phase !== 'conflict' && latest.current.phase !== 'save-unconfirmed') {
      void run();
    }
  }

  function isCurrentAndOpen() {
    return latest.current === view && !request.current && details.current?.open;
  }

  const { phase } = view;
  const busy = phase === 'reading' || phase === 'saving';
  const confirmed = phase === 'ready' || phase === 'saved';

  function refresh() {
    if (!busy) {
      void run();
    }
  }

  return {
    panel: { details, open, onToggle, view, day, busy, confirmed, refresh, refreshRef },
    setDay,
    formRef,
    isCurrentAndOpen,
    save: (payload: AnalystReviewCommand) => void run(payload),
  };
}
