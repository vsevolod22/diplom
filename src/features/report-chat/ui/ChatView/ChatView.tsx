import { ArrowUp, MessageCircle } from 'lucide-react';
import { sameChatBinding, validChatQuestion } from '@/shared/api/scans/llmChatContract';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { identifierCountsTotal } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Button } from '@/shared/ui/actions/Button';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { CopyText, SafeMarkdown } from '@/shared/ui/safe-markdown';
import { ChatBubble, ChatThinking } from '../ChatConversation/ChatConversation';
import './chat-presentation.css';
import { clarifyCitedPackageNames } from '@/features/report-sources';
import { chatAnswerText, citedChatFacts } from '../../model/chatAnswerText';
import { questionDrafts } from '../../model/questionDrafts';
import {
  checkLabels,
  coverageLabel,
  coverageReason,
  readinessMessages,
  sourceLabel,
} from '../../model/chatPresentation';
import { ChatComposer } from '../ChatComposer/ChatComposer';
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

export function ChatView({
  status,
  snapshot,
  readiness,
  question,
  outgoingQuestion,
  pending,
  visible,
  autoDraft = false,
  feedback,
  operation,
  available,
  current,
  refresh,
  checkHistory,
  mutate,
  setQuestion,
  questionInput,
  chatContent,
  followLatest,
  onNavigateSource,
  onShowScore,
  context,
  questionFeedback,
  questionInvalid,
  needsReadiness,
  generationAllowed,
  connection,
  consentStatus,
  consentDialogOpen,
  closeConsentDialog,
  confirmConsentAndSend,
  legacyBlocked,
}: ChatViewProps) {
  const disclosure = context?.disclosure;
  const sourceChat = status.platform === 'source';
  const asksAboutScore =
    !sourceChat &&
    onShowScore &&
    !pending &&
    (status.state === 'completed' || status.state === 'partial') &&
    /(?<!\p{L})(?:индекс(?:а|у|ом|е)?|балл(?:а|ов|ы|у|е)?|оценк[ауи]\s+(?:безопасности|\d+\s*\/\s*100))(?!\p{L})/iu.test(
      question,
    );
  const inlineError = feedback?.tone === 'error' && feedback.message ? feedback : null;
  const statusMessage = feedback?.tone === 'status' && feedback.message ? feedback : null;
  const latestTurn = snapshot?.history.turns.at(-1);
  const noEvidence = snapshot?.sources.length === 0;
  const noticeId = 'scan-chat-send-help';
  const operatorNotice = readinessMessages['configuration-required'];
  const connectionText =
    connection === readinessMessages['accounting-configuration-required'] ? operatorNotice : connection;
  const otherBlockers =
    readiness?.blockers
      .map((blocker) =>
        blocker === 'accounting-configuration-required' ? operatorNotice : readinessMessages[blocker],
      )
      .filter((label) => label !== connectionText) ?? [];
  const consentResolved = !context?.requiresSavedConsent || consentStatus !== 'checking';
  const sendEnabled =
    available && !!context && !noEvidence && !legacyBlocked && consentResolved && validChatQuestion(question);
  const feedbackIds = `scan-chat-input-help${questionInvalid ? ' scan-chat-input-error' : ''}`;
  const composerDescription = [
    feedbackIds,
    noEvidence ? noticeId : null,
    asksAboutScore ? 'scan-chat-score-help' : null,
  ]
    .filter(Boolean)
    .join(' ');
  useErrorToast(visible && current() && !pending ? inlineError?.message : null);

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
        ref={chatContent}
        onScroll={(event) => {
          const element = event.currentTarget;
          followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 64;
        }}
      >
        {['partial', 'failed', 'cancelled'].includes(status.state) ? (
          <p className="scan-chat-report-note">
            ИИ может ошибаться. Проверяйте ответы по источникам и отчёту.
          </p>
        ) : null}

        {pending && operation === 'read' && !snapshot ? (
          <div className="scan-chat-skeleton" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <div key={index} className={`scan-chat-skeleton__bubble scan-chat-skeleton__bubble--${index}`}>
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : null}
        {snapshot && pending && operation === 'read' ? (
          <Alert tone="warning">
            До конца проверки показана предыдущая история. Отправка приостановлена.
          </Alert>
        ) : null}
        {statusMessage ? (
          <p role="status" className="scan-chat-status">
            {statusMessage.message}
          </p>
        ) : null}
        {inlineError && !snapshot && !pending ? (
          <div className="scan-chat-feedback">
            <Button type="button" variant="secondary" disabled={!current()} onClick={refresh}>
              Повторить загрузку
            </Button>
          </div>
        ) : null}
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
                {generationAllowed && !question && available ? (
                  <div className="scan-chat-drafts" role="group" aria-label="Подготовить вопрос без отправки">
                    {questionDrafts(snapshot.sources).map(({ label, text }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          if (!current()) {
                            return;
                          }

                          setQuestion(text);
                          questionInput.current?.focus();
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="scan-chat-conversation" aria-label="Переписка">
              {snapshot.history.turns.map((turn, index) => {
                const facts = turn.state === 'completed' ? citedChatFacts(turn.reply.sources, context) : [];
                const replyText =
                  turn.state === 'completed'
                    ? clarifyCitedPackageNames(
                        chatAnswerText(turn.reply.text),
                        turn.reply.sources.map(({ finding }) => finding),
                      )
                    : '';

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
                          <CopyText
                            text={
                              facts.length ? `${replyText}\n\nИз отчёта:\n${facts.join('\n')}` : replyText
                            }
                          />
                        </div>
                        <SafeMarkdown text={replyText} copyInHeader />
                        {facts.length ? (
                          <div className="scan-chat-cited-facts">
                            <strong>Из отчёта</strong>
                            {facts.map((fact, i) => (
                              <p key={i}>{fact}</p>
                            ))}
                          </div>
                        ) : null}
                        <ChatSourceList
                          sources={turn.reply.sources}
                          current={context}
                          prefix={`chat-${turn.id}`}
                          onNavigate={
                            onNavigateSource
                              ? (category) => current() && !pending && onNavigateSource(category)
                              : undefined
                          }
                          disabled={pending}
                        />
                      </ChatBubble>
                    ) : (
                      <div
                        className="scan-chat-turn-status"
                        role={turn.state === 'pending' ? 'status' : undefined}
                      >
                        <p>
                          {turn.state === 'pending'
                            ? 'Запрос ещё выполняется. Обновите историю позже.'
                            : turn.state === 'cancelled'
                              ? 'Запрос отменён.'
                              : turn.state === 'failed'
                                ? 'Не удалось получить ответ.'
                                : 'Запрос прерван.'}
                        </p>
                        {turn.state !== 'pending' &&
                        index === snapshot.history.turns.length - 1 &&
                        sameChatBinding(turn.report, context) &&
                        snapshot.sources.length > 0 ? (
                          <details className="scan-chat-facts">
                            <summary>Находки отчёта без ИИ ({snapshot.sources.length})</summary>
                            <ul>
                              {snapshot.sources.slice(0, 3).map((source) => (
                                <li key={source.findingId}>
                                  {checkLabels[source.check]}: {sourceLabel(source.label)}
                                  {source.check === 'vuln' && source.packageName
                                    ? ` · ${source.packageName}${source.installedVersion ? `@${source.installedVersion}` : ''}`
                                    : null}
                                </li>
                              ))}
                            </ul>
                            {snapshot.sources.length > 3 ? (
                              <small>Показаны первые три находки. Остальные — в отчёте.</small>
                            ) : null}
                          </details>
                        ) : null}
                        {turn.state === 'pending' ? (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={pending || !current()}
                            onClick={refresh}
                          >
                            Обновить историю
                          </Button>
                        ) : !question ? (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={!available || !generationAllowed}
                            onClick={() => {
                              setQuestion(turn.question);
                              questionInput.current?.focus();
                            }}
                          >
                            Подготовить повтор вопроса
                          </Button>
                        ) : null}
                      </div>
                    )}
                  </article>
                );
              })}
              {latestTurn?.state === 'completed' &&
              latestTurn.question !== FOLLOW_UP &&
              sameChatBinding(latestTurn.report, context) &&
              generationAllowed &&
              available &&
              !question &&
              !inlineError ? (
                <div
                  className="scan-chat-drafts"
                  role="group"
                  aria-label="Подготовить уточнение без отправки"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!current()) {
                        return;
                      }

                      setQuestion(FOLLOW_UP);
                      questionInput.current?.focus();
                    }}
                  >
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
      <form
        className="scan-a1__compose"
        aria-label="Отправка вопроса по отчёту"
        onSubmit={(event) => {
          event.preventDefault();

          if (sendEnabled && questionInput.current) {
            mutate('chat');
          }
        }}
      >
        {noEvidence ? (
          <p id={noticeId} role="status" className="scan-chat-paid-notice">
            Для ответа нужна хотя бы одна находка.
          </p>
        ) : legacyBlocked ? (
          <p id={noticeId} className="scan-chat-paid-notice" role="status">
            Чат доступен только для чтения.
          </p>
        ) : null}
        {inlineError?.chatFailure?.recoverable && snapshot ? (
          <div className="scan-chat-error-row">
            <Button type="button" variant="secondary" disabled={!current()} onClick={checkHistory}>
              Проверить историю
            </Button>
          </div>
        ) : null}
        <div className="scan-chat-compose-field">
          <ChatComposer
            textareaRef={questionInput}
            value={pending && operation === 'chat' ? '' : question}
            sending={pending && operation === 'chat'}
            onChange={setQuestion}
            onSubmit={() => {
              if (sendEnabled) {
                mutate('chat');
              }
            }}
            disabled={noEvidence || (pending && operation !== 'read')}
            invalid={questionInvalid}
            describedBy={composerDescription}
          >
            <div className="scan-chat-compose-actions">
              <div className="scan-chat-compose-feedback">
                <InlineStatus id="scan-chat-input-error" aria-live="polite">
                  {questionInvalid ? questionFeedback : null}
                </InlineStatus>
              </div>
              <button
                className="scan-chat-send"
                type="submit"
                aria-label="Отправить вопрос"
                title="Отправить вопрос"
                aria-describedby={composerDescription}
                disabled={!sendEnabled}
              >
                <ArrowUp size={20} strokeWidth={2.5} aria-hidden="true" />
                Отправить вопрос
              </button>
            </div>
          </ChatComposer>
        </div>
        {asksAboutScore ? (
          <p className="scan-chat-paid-notice" id="scan-chat-score-help" role="status">
            ИИ не видит расчёт баллов.{' '}
            <button type="button" className="scan-chat-score-link" onClick={onShowScore}>
              Показать расчёт без отправки вопроса
            </button>
          </p>
        ) : null}
        <small id="scan-chat-input-help" className="scan-chat-sr-only">
          Shift+Enter — новая строка. Ссылки HTTP и HTTPS отправляются как текст. HTML не поддерживается.
        </small>
        <p id="scan-chat-connection" role="status" aria-label="Состояние подключения чата" aria-live="polite">
          {connectionText}
        </p>
      </form>
      <div className="scan-chat-utilities">
        <div className="scan-chat-info-action">
          <ScanInfoDialog title="Данные и использование" description="Покрытие отчёта и история чата.">
            {needsReadiness ? (
              <section aria-label="Настройки подключения">
                <h4>Настройки подключения</h4>
                {readiness ? (
                  <>
                    <p>
                      {readiness.localReady
                        ? 'Проверены только настройки подключения.'
                        : 'Отправка недоступна.'}
                    </p>
                    {otherBlockers.length > 0 ? (
                      <ul>
                        {[...new Set(otherBlockers)].map((label) => (
                          <li key={label}>{label}</li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                ) : (
                  <p>
                    Настройки подключения не подтверждены. Историю можно читать независимо; новая отправка
                    запрещена до подтверждения настроек.
                  </p>
                )}
              </section>
            ) : null}
            {snapshot && context ? (
              <>
                {status.profile === PUBLIC_IMAGE_PROFILE ? (
                  <div aria-label="Границы отчёта публичного образа в чате">
                    <p>
                      Весь сохранённый отчёт:{' '}
                      {status.identifierCounts
                        ? `находок всего: ${context.findingCount}; из них записей об уязвимостях: ${identifierCountsTotal(status.identifierCounts)}; CVE: ${status.identifierCounts.cve}; Debian TEMP: ${status.identifierCounts.debianTemp}; Debian DLA: ${status.identifierCounts.debianDla ?? 0}`
                        : 'число находок и их распределение по типам идентификаторов неизвестно'}
                      . Debian TEMP и бюллетени Debian DLA — не CVE.
                    </p>
                    <p>
                      Покрытие уязвимостей: {coverageLabel(status.perCheck?.vuln?.outcome)}; ОС:{' '}
                      {coverageLabel(status.perCheck?.vuln?.os?.outcome)}; Node.js:{' '}
                      {coverageLabel(status.perCheck?.vuln?.node?.outcome)}
                      {status.perCheck?.vuln?.node?.outcome === 'unsupported'
                        ? ` · ${coverageReason(status.perCheck.vuln.node.reason)}`
                        : ''}
                      . Непроверенное покрытие не означает отсутствие находок.
                    </p>
                  </div>
                ) : null}
                <dl className="scan-a1__facts">
                  <div>
                    <dt>Привязка</dt>
                    <dd>
                      {context.scanId} · {context.digest} · {context.platform} · отчёт {context.reportVersion}
                    </dd>
                  </div>
                  <div>
                    <dt>История</dt>
                    <dd>
                      Владелец + скан · поколение {context.epoch} · ревизия {context.revision}
                    </dd>
                  </div>
                </dl>
                <p>
                  История хранится на сервере без автоматического срока удаления. Удаление выполняет оператор.
                  Кэш хранит контекст, не ответы.
                </p>
                {disclosure ? (
                  <>
                    <p>
                      {disclosure.provider} · {disclosure.model}
                      {disclosure.provider === 'OpenRouter' ? ' · регион не ограничен' : ''}.
                    </p>
                    <small>Политика чата {context.policyVersion}</small>
                  </>
                ) : null}
              </>
            ) : null}
          </ScanInfoDialog>
        </div>
      </div>
      <ChatConsentDialog
        open={consentDialogOpen}
        disabled={!available || pending}
        onCancel={closeConsentDialog}
        onConfirm={confirmConsentAndSend}
      />
    </section>
  );
}
