import { MessageCircle } from 'lucide-react';
import { sameChatBinding, validChatQuestion } from '@/shared/api/scans/llmChatContract';
import { ChatReportInfo } from './ChatReportInfo/ChatReportInfo';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { CopyText, SafeMarkdown } from '@/shared/ui/safe-markdown';
import { ChatBubble, ChatThinking } from '../ChatConversation/ChatConversation';
import './chat-presentation.css';
import { asksAboutScore, chatConnection, presentTurn, type ChatAction } from './chatViewState';
import { questionDrafts } from '../../model/questionDrafts';
import { ChatHistoryStatus } from './ChatHistoryStatus/ChatHistoryStatus';
import { ChatTurnStatus } from './ChatTurnStatus/ChatTurnStatus';
import { ChatQuestionForm } from './ChatQuestionForm/ChatQuestionForm';
import { ChatConsentDialog } from '../ChatConsentPrompt/ChatConsentPrompt';
import { ChatSourceList } from '../ChatSourceList/ChatSourceList';
import type { useScanChat } from '../../model/useScanChat';

const FOLLOW_UP =
  'Уточни по предыдущему ответу: как проверить первое исправление и какой результат ожидать? Не повторяй список пакетов, версии и коды уязвимостей.';

type ChatViewProps = ReturnType<typeof useScanChat> & {
  visible: boolean;
  autoDraft?: boolean;
  onNavigateSource?: ReportSourceNavigate;
  onShowScore?: () => boolean;
};

export function ChatView(props: ChatViewProps) {
  const { status, snapshot, context, readiness, feedback, operation, pending, visible } = props;
  const { question, questionInput, setQuestion, outgoingQuestion, autoDraft = false } = props;
  const { available, generationAllowed, legacyBlocked, consentStatus, current, onNavigateSource } = props;
  const { connectionText, otherBlockers } = chatConnection(props.connection, readiness);
  const inlineError = feedback?.tone === 'error' && feedback.message ? feedback : null;
  const latestTurn = snapshot?.history.turns.at(-1);
  const noEvidence = snapshot?.sources.length === 0;
  const sending = pending && operation === 'chat';
  const consentResolved = !context?.requiresSavedConsent || consentStatus !== 'checking';
  const sendEnabled =
    available && !!context && !noEvidence && !legacyBlocked && consentResolved && validChatQuestion(question);
  const canPrepare = generationAllowed && available;
  const canSuggest = canPrepare && !question;
  const showFollowUp =
    latestTurn?.state === 'completed' &&
    latestTurn.question !== FOLLOW_UP &&
    !!context &&
    sameChatBinding(latestTurn.report, context) &&
    canSuggest &&
    !inlineError;
  const navigate: ReportSourceNavigate | undefined = onNavigateSource
    ? (category) => current() && !pending && onNavigateSource(category)
    : undefined;
  useErrorToast(visible && current() && !pending ? inlineError?.message : null);

  function fillDraft(text: string) {
    setQuestion(text);
    questionInput.current?.focus();
  }

  function selectSuggestion(text: string) {
    if (current()) {
      fillDraft(text);
    }
  }

  function historyAction(onClick: () => void, busy = false): ChatAction {
    return { disabled: busy || !current(), onClick };
  }

  function retryDraft(text: string): ChatAction | undefined {
    return question ? undefined : { disabled: !canPrepare, onClick: () => fillDraft(text) };
  }

  return (
    <section
      id="scan-report-chat"
      className="scan-a1__chat"
      tabIndex={-1}
      aria-label="Чат по отчёту"
      aria-busy={pending}
      style={{ minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}
    >
      <div
        className="scan-chat-content"
        ref={props.chatContent}
        onScroll={(event) => {
          const element = event.currentTarget;
          props.followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 64;
        }}
      >
        <ChatHistoryStatus
          state={status.state}
          reading={pending && operation === 'read'}
          hasSnapshot={!!snapshot}
          message={feedback?.tone === 'status' ? feedback.message : undefined}
          retry={inlineError && !snapshot && !pending ? historyAction(props.refresh) : undefined}
        />
        {snapshot && context ? (
          <>
            {!snapshot.history.turns.length && !outgoingQuestion && !autoDraft ? (
              <div className="scan-chat-empty">
                <MessageCircle size={28} aria-hidden="true" />
                <h3>
                  {noEvidence
                    ? 'Нет находок для разбора'
                    : generationAllowed
                      ? 'Напишите первое сообщение'
                      : 'Сообщений пока нет'}
                </h3>
                {canSuggest ? (
                  <div className="scan-chat-drafts" role="group" aria-label="Подготовить вопрос без отправки">
                    {questionDrafts(snapshot.sources).map(({ label, text }) => (
                      <button key={label} type="button" onClick={() => selectSuggestion(text)}>
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="scan-chat-conversation" aria-label="Переписка">
              {snapshot.history.turns.map((entry, index) => {
                const latestSources =
                  index === snapshot.history.turns.length - 1 ? snapshot.sources : undefined;
                const turn = presentTurn(entry, context, latestSources);

                return (
                  <article key={turn.id}>
                    <ChatBubble direction="outgoing">
                      <div className="scan-chat-message-head">
                        <h5>Вопрос</h5>
                        <CopyText text={turn.question} />
                      </div>
                      <SafeMarkdown text={turn.question} copyInHeader />
                    </ChatBubble>
                    {turn.state === 'completed' ? (
                      <ChatBubble direction="incoming">
                        <div className="scan-chat-message-head">
                          <h5>Ответ · проверьте по источникам</h5>
                          <CopyText text={turn.reply.copyText} />
                        </div>
                        <SafeMarkdown text={turn.reply.text} copyInHeader />
                        {turn.reply.facts.length ? (
                          <div className="scan-chat-cited-facts">
                            <strong>Из отчёта</strong>
                            {turn.reply.facts.map((fact, i) => (
                              <p key={i}>{fact}</p>
                            ))}
                          </div>
                        ) : null}
                        <ChatSourceList
                          sources={turn.reply.sources}
                          current={context}
                          prefix={`chat-${turn.id}`}
                          onNavigate={navigate}
                          disabled={pending}
                        />
                      </ChatBubble>
                    ) : (
                      <ChatTurnStatus
                        state={turn.state}
                        sources={turn.sources}
                        action={
                          turn.state === 'pending'
                            ? historyAction(props.refresh, pending)
                            : retryDraft(turn.question)
                        }
                      />
                    )}
                  </article>
                );
              })}
              {showFollowUp ? (
                <div
                  className="scan-chat-drafts"
                  role="group"
                  aria-label="Подготовить уточнение без отправки"
                >
                  <button type="button" onClick={() => selectSuggestion(FOLLOW_UP)}>
                    Уточнить, как проверить исправление
                  </button>
                </div>
              ) : null}
              {outgoingQuestion ? (
                <article key={outgoingQuestion.mutationId} aria-label="Текущий вопрос">
                  <ChatBubble direction="outgoing">
                    <div className="scan-chat-message-head">
                      <h5>Вопрос</h5>
                    </div>
                    <SafeMarkdown text={outgoingQuestion.question} showCopy={false} />
                  </ChatBubble>
                  <ChatThinking phase={outgoingQuestion.phase} />
                </article>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
      <ChatQuestionForm
        editor={{
          textareaRef: questionInput,
          value: sending ? '' : question,
          sending,
          onChange: setQuestion,
          disabled: noEvidence || (pending && operation !== 'read'),
          invalid: props.questionInvalid,
        }}
        feedback={props.questionFeedback}
        noEvidence={noEvidence}
        legacyBlocked={legacyBlocked}
        connectionText={connectionText}
        checkHistory={
          inlineError?.chatFailure?.recoverable && snapshot ? historyAction(props.checkHistory) : undefined
        }
        onSend={sendEnabled ? () => props.mutate('chat') : undefined}
        onShowScore={
          props.onShowScore && !pending && asksAboutScore(status, question) ? props.onShowScore : undefined
        }
      />
      <ChatReportInfo
        status={status}
        context={snapshot ? context : undefined}
        needsReadiness={props.needsReadiness}
        readiness={readiness}
        otherBlockers={otherBlockers}
      />
      <ChatConsentDialog
        open={props.consentDialogOpen}
        disabled={!available || pending}
        onCancel={props.closeConsentDialog}
        onConfirm={props.confirmConsentAndSend}
      />
    </section>
  );
}
