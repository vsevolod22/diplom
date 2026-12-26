import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';

import type { GitHubLunaContext } from '@/shared/api/scans/githubScanTransport';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';

import { GenerationActions } from '../GenerationActions/GenerationActions';
import { SavedExplanation } from '../SavedExplanation/SavedExplanation';
import { classifyFailure, deliveryState, requestError } from '../model/delivery';
import { useLunaFocus } from '../model/useLunaFocus';
import { useLunaQuery } from '../model/useLunaQuery';
import type { LunaRequest, LunaAnalysisProps, SendFailure } from '../model/types';

type FindingProps = LunaRequest &
  Pick<LunaAnalysisProps, 'report' | 'onShowFinding'> & {
    sent: ReadonlyMap<string, SendFailure | null>;
    onSend: (attempt: string, failure: SendFailure | null) => void;
    onClearAttempt: (attempt: string) => void;
  };

export function LunaFinding({
  report,
  scanId,
  reportKey,
  scope,
  transport,
  sent,
  onSend,
  onClearAttempt,
  onShowFinding,
}: FindingProps) {
  const guard = useClickGuard();

  const [sending, setSending] = useState(false);
  const [confirmation, setConfirmation] = useState<GitHubLunaContext | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [retryingLookup, setRetryingLookup] = useState(false);
  const operation = useRef<AbortController | null>(null);

  const { explanationHeading, deliveryStatus, restoreFocus, trackSubmit, trackReadAction, readTarget } =
    useLunaFocus();
  useEffect(() => () => operation.current?.abort(), []);

  const { lookup, context, findingId, readAfterSend, saveReply } = useLunaQuery({
    scope,
    scanId,
    transport,
    reportKey,
  });
  const attempt = context ? JSON.stringify([findingId, context.reportVersion]) : null;
  const submitted = attempt !== null && sent.has(attempt);
  const sendError = attempt === null ? null : sent.get(attempt);

  const { explanation, canOffer, coverage, registered, notice, errorMessage } = deliveryState(
    context,
    submitted,
    sendError,
    statusFeedback,
  );
  const showSubmit = canOffer || sending;
  const lookupNotice =
    !lookup.isFetching && lookup.isError
      ? requestError(lookup.error, 'Не удалось загрузить условия запроса.')
      : null;

  useErrorToast(
    !sending && !explanation && !registered && !checkingStatus ? (lookupNotice ?? errorMessage) : null,
  );

  useLayoutEffect(() => {
    restoreFocus(transport.isCurrent());
  });

  async function checkExplanationStatus() {
    if (!context || !attempt || operation.current || !transport.isCurrent()) {
      return;
    }

    const controller = new AbortController();
    operation.current = controller;
    setCheckingStatus(true);
    setStatusFeedback(null);
    try {
      const fresh = await readAfterSend(context.reportVersion, controller.signal, [0]);

      if (controller.signal.aborted || !transport.isCurrent()) {
        return;
      }

      if (!fresh) {
        setStatusFeedback('Статус запроса неизвестен');
      } else if (fresh.admission === 'already-sent' || fresh.explanation) {
        onSend(attempt, null);
      } else if (sendError?.allowRetryAfterStatus && fresh.admission === 'fits' && fresh.policyVersion) {
        onClearAttempt(attempt);
        setStatusFeedback('Запрос не отправлен.');
      }
    } finally {
      operation.current = null;

      if (!controller.signal.aborted && transport.isCurrent()) {
        setCheckingStatus(false);
      }
    }
  }

  async function confirmGeneration() {
    if (
      confirmation !== context ||
      !canOffer ||
      !context?.policyVersion ||
      !attempt ||
      operation.current ||
      !transport.isCurrent()
    ) {
      return;
    }

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setConfirmation(null);
    onSend(attempt, null);
    setSending(true);
    setStatusFeedback(null);
    const { reportVersion, policyVersion } = context;
    try {
      const reply = await transport.explainLuna(
        scanId,
        findingId,
        { intent: 'explicit', reportVersion, consent: { accepted: true, policyVersion } },
        controller.signal,
      );

      if (!current()) {
        return;
      }

      saveReply(reportVersion, policyVersion, reply);
    } catch (error) {
      if (!current()) {
        return;
      }

      const { uncertain, failure } = classifyFailure(error);
      const fresh = uncertain ? await readAfterSend(reportVersion, controller.signal) : null;

      if (fresh?.explanation || fresh?.admission === 'already-sent') {
        return;
      }

      if (current()) {
        onSend(attempt, failure());
      }
    } finally {
      operation.current = null;

      if (current()) {
        setSending(false);
      }
    }
  }

  return (
    <>
      {lookup.isFetching && !sending ? (
        <p role="status" className="github-luna-analysis__loading">
          <LoaderCircle size={16} aria-hidden="true" />
          Загружаем условия…
        </p>
      ) : null}
      {explanation ? (
        <SavedExplanation
          report={report}
          explanation={explanation}
          selection={context?.selection}
          citations={context?.citations}
          headingRef={explanationHeading}
          onShowFinding={onShowFinding}
        />
      ) : null}
      {lookupNotice || retryingLookup ? (
        <GuardedButton
          ref={trackReadAction}
          onClickCapture={guard}
          aria-disabled={lookup.isFetching || retryingLookup || undefined}
          onClick={() => {
            setRetryingLookup(true);
            void lookup.refetch({ cancelRefetch: false }).finally(() => setRetryingLookup(false));
          }}
        >
          Загрузить условия
        </GuardedButton>
      ) : null}
      {!explanation && !sending && (notice || submitted || registered) ? (
        <div className="github-luna-analysis__delivery">
          <p ref={deliveryStatus} role="status" tabIndex={-1} className={notice ? undefined : 'sr-only'}>
            {notice ?? 'Можно проверить статус запроса.'}
          </p>
          {submitted || registered ? (
            <GuardedButton
              ref={trackReadAction}
              onClickCapture={guard}
              aria-disabled={checkingStatus || undefined}
              onClick={() => void checkExplanationStatus()}
            >
              {checkingStatus ? 'Проверяем статус…' : 'Проверить статус'}
            </GuardedButton>
          ) : null}
        </div>
      ) : null}
      {showSubmit ? (
        <GenerationActions
          guard={guard}
          coverage={coverage}
          trackSubmit={trackSubmit}
          sending={sending}
          canOffer={canOffer}
          confirming={canOffer && confirmation === context}
          onOpenChange={(open) => setConfirmation(open ? context : null)}
          onConfirm={() => void confirmGeneration()}
          onCloseFocus={() => {
            if (document.activeElement === document.body && transport.isCurrent()) {
              readTarget()?.focus();
            }
          }}
        />
      ) : null}
      <InlineStatus className="sr-only">{sending ? 'Ждём ответ Luna…' : ''}</InlineStatus>
    </>
  );
}
