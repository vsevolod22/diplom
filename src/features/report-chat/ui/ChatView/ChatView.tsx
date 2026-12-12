import { lazy, Suspense } from 'react';
import { ArrowUp, MessageCircle } from 'lucide-react';
import { sameChatBinding, validChatText } from '@/shared/api/scans/llmChatContract';

import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { identifierCountsTotal } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Button } from '@/shared/ui/actions/Button';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';

import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { CopyText, SafeMarkdown } from '@/shared/ui/safe-markdown';
import { ChatBubble, ChatThinking } from '../ChatConversation/ChatConversation';
import './chat-presentation.css';
import { clarifyCitedPackageNames } from '@/features/report-sources';
import { chatAnswerText } from '../../model/chatAnswerText';
import { SCAN_CHAT_INPUT_BYTE_LIMIT } from '../../model/scanChatInputFeedback';
import { questionDrafts } from '../../model/questionDrafts';
import { checkLabels, coverageLabel, coverageReason, readinessMessages, sourceLabel } from '../../model/chatPresentation';
import { ChatConsentDetails, ChatConsentPrompt, ChatSendTerms } from '../ChatConsentPrompt/ChatConsentPrompt';
import { ChatSourceList } from '../ChatSourceList/ChatSourceList';
import type { useScanChat } from '../../model/useScanChat';

const ChatMarkdownComposer = lazy(() =>
  import('../ChatMarkdownComposer/ChatMarkdownComposer').then((module) => ({
    default: module.ChatMarkdownComposer,
  })),
);

type ChatViewProps = ReturnType<typeof useScanChat> & {
  visible: boolean;
  onNavigateSource?: ReportSourceNavigate;
};

export function ChatView({
  status,
  snapshot,
  readiness,
  question,
  outgoingQuestion,
  pending,
  visible,
  feedback,
  operation,
  available,
  current,
  refresh,
  mutate,
  setQuestion,
  questionInput,
  chatContent,
  followLatest,
  onNavigateSource,
  context,
  questionFeedback,
  questionInvalid,
  needsReadiness,
  generationAllowed,
  connection,
  consentKey,
  consentStatus,
  acceptConsent,
  recheckConsent,
  legacyBlocked,
}: ChatViewProps) {
  const disclosure = context?.disclosure;
  const requiresSavedConsent = context?.requiresSavedConsent === true;
  const hasSavedConsent = requiresSavedConsent && consentStatus === 'saved';
  const noEvidence = snapshot?.sources.length === 0;
  const showComposerNotice = noEvidence || legacyBlocked || !disclosure || !hasSavedConsent;
  const noticeId = noEvidence || disclosure || legacyBlocked ? 'scan-chat-send-help' : 'scan-chat-compose-safety';
  const operatorNotice = readinessMessages['configuration-required'];
  const connectionText =
    connection === readinessMessages['accounting-configuration-required'] ? operatorNotice : connection;
  const otherBlockers =
    readiness?.blockers
      .map((blocker) =>
        blocker === 'accounting-configuration-required' ? operatorNotice : readinessMessages[blocker],
      )
      .filter((label) => label !== connectionText) ?? [];
  const feedbackIds = `scan-chat-input-help scan-chat-input-count${questionInvalid ? ' scan-chat-input-error' : ''}`;
  const composerDescription = showComposerNotice ? `${feedbackIds} ${noticeId}` : feedbackIds;
  const consentError =
    consentStatus === 'save-error'
      ? 'Не удалось сохранить согласие. Вопрос не отправлен.'
      : consentStatus === 'read-error'
        ? 'Не удалось проверить согласие.'
        : null;
  useErrorToast(
    visible && current() && !pending
      ? (consentError ?? (feedback?.tone === 'error' ? feedback.message : null))
      : null,
  );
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
        {feedback?.tone === 'status' ? <p role="status">{feedback.message}</p> : null}
        {feedback?.tone === 'error' && !snapshot && !pending ? (
          <div className="scan-chat-feedback">
            <p>{feedback.message}</p>
            <Button type="button" variant="secondary" disabled={!current()} onClick={refresh}>
              Повторить загрузку
            </Button>
          </div>
        ) : null}
        {snapshot && context ? (
          <>
            {!snapshot.history.turns.length && !outgoingQuestion ? (
              <div className="scan-chat-empty">
                <MessageCircle size={28} aria-hidden="true" />
                <h3>{noEvidence ? 'Нет находок для разбора' : generationAllowed ? 'Напишите первое сообщение' : 'Сообщений пока нет'}</h3>
                {generationAllowed && !question && available ? (
                  <div className="scan-chat-drafts" role="group" aria-label="Подготовить вопрос без отправки">
                    {questionDrafts(snapshot.sources).map(({ label, text }) => (
                      <button key={label} type="button" onClick={() => {
                        if (!current()) return;
                        setQuestion(text);
                        questionInput.current?.focus();
                      }}>
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="scan-chat-conversation" aria-label="Переписка">
              {snapshot.history.turns.map((turn, index) => {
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
                        <h5>
                          Вопрос
                          {turn.state === 'pending'
                            ? null
                            : ` · ${
                                {
                                  completed: 'ответ сохранён',
                                  failed: 'ошибка',
                                  cancelled: 'отменён',
                                  interrupted: 'прерван',
                                }[turn.state]
                              }`}
                        </h5>
                        <CopyText text={turn.question} />
                      </div>
                      <SafeMarkdown text={turn.question} copyInHeader />
                    </ChatBubble>
                    {turn.state === 'completed' ? (
                      <ChatBubble direction="incoming">
                        <div className="scan-chat-message-head">
                          <h5>Ответ · проверьте по источникам</h5>
                          <CopyText text={replyText} />
                        </div>
                        <SafeMarkdown text={replyText} copyInHeader />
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
                      <div className="scan-chat-turn-status" role="status">
                        <p>
                          {turn.state === 'pending'
                            ? 'Запрос ещё выполняется. Обновите историю позже.'
                            : 'Ответ не подтверждён. Запрос мог быть учтён. Повторная отправка — новый запрос.'}
                        </p>
                        {turn.state !== 'pending' && index === snapshot.history.turns.length - 1 &&
                          sameChatBinding(turn.report, context) && snapshot.sources.length > 0 ? (
                          <details className="scan-chat-facts">
                            <summary>Находки отчёта без ИИ ({snapshot.sources.length})</summary>
                            <ul>
                              {snapshot.sources.slice(0, 3).map(source => (
                                <li key={source.findingId}>{checkLabels[source.check]}: {sourceLabel(source.label)}</li>
                              ))}
                            </ul>
                            {snapshot.sources.length > 3 ? <small>Показаны первые три находки. Остальные — в отчёте.</small> : null}
                          </details>
                        ) : null}
                        {turn.state === 'pending' ? (
                          <Button type="button" variant="secondary" disabled={pending || !current()} onClick={refresh}>
                            Обновить историю
                          </Button>
                        ) : !question ? (
                          <Button
                            type="button"
                            variant="secondary"
                            aria-describedby={`chat-draft-${turn.id}`}
                            disabled={!available || !generationAllowed}
                            onClick={() => {
                              setQuestion(turn.question);
                              questionInput.current?.focus();
                            }}
                          >
                            Подготовить повтор вопроса
                          </Button>
                        ) : null}
                        {turn.state !== 'pending' && !question ? (
                          <small id={`chat-draft-${turn.id}`} className="scan-chat-sr-only">
                            Вернуть черновик без отправки.
                          </small>
                        ) : null}
                      </div>
                    )}
                  </article>
                );
              })}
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
          mutate('chat');
        }}
      >
        {noEvidence ? (
          <p id="scan-chat-send-help" role="status" className="scan-chat-paid-notice">
            Для ответа нужна хотя бы одна находка. Проверьте в отчёте, какие этапы завершены.
          </p>
        ) : !showComposerNotice ? null : legacyBlocked ? (
          <p id="scan-chat-send-help" className="scan-chat-paid-notice" role="status">
            Чат доступен только для чтения: сервер не поддерживает проверку согласия.
          </p>
        ) : disclosure && requiresSavedConsent ? (
          consentStatus === 'checking' || consentStatus === 'read-error' ? (
            <div className="scan-chat-consent-status mb-2 text-sm">
              <p id="scan-chat-send-help" role="status">
                {consentStatus === 'checking'
                  ? 'Проверяем сохранённое согласие…'
                  : 'Отправка недоступна без согласия.'}
              </p>
              {consentStatus === 'read-error' ? (
                <Button type="button" variant="secondary" disabled={!available} onClick={recheckConsent}>
                  Проверить согласие снова
                </Button>
              ) : null}
            </div>
          ) : (
            <ChatConsentPrompt
              key={consentKey}
              disclosure={disclosure}
              saving={consentStatus === 'saving'}
              disabled={!available}
              onAccept={() => {
                acceptConsent();
                questionInput.current?.focus();
              }}
            />
          )
        ) : disclosure ? (
          <ChatSendTerms disclosure={disclosure} />
        ) : (
          <p id="scan-chat-compose-safety" className="scan-chat-paid-notice">
            Не вводите секреты
          </p>
        )}
        <div className="scan-chat-compose-field">
          <Suspense
            fallback={
              <div className="scan-chat-editor-skeleton" role="status" aria-label="Загрузка редактора" />
            }
          >
            <ChatMarkdownComposer
              textareaRef={questionInput}
              value={pending && operation === 'chat' ? '' : question}
              onChange={setQuestion}
              onSubmit={() => mutate('chat')}
              disabled={noEvidence || (pending && operation !== 'read' && operation !== 'consent')}
              invalid={questionInvalid}
              describedBy={composerDescription}
            />
          </Suspense>
          <div className="scan-chat-compose-actions">
            <button
              className="scan-chat-send"
              type="submit"
              aria-label="Отправить вопрос"
              title="Отправить вопрос"
              aria-describedby={`${composerDescription} scan-chat-connection`}
              disabled={!available || !generationAllowed || !validChatText(question)}
            >
              <ArrowUp size={20} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
        </div>
        <p id="scan-chat-input-count" hidden={utf8Bytes(question) < SCAN_CHAT_INPUT_BYTE_LIMIT * 0.9}>
          {utf8Bytes(question)} / {SCAN_CHAT_INPUT_BYTE_LIMIT} байт UTF-8
        </p>
        <InlineStatus id="scan-chat-input-error" aria-live="polite">
          {questionInvalid ? questionFeedback : null}
        </InlineStatus>
        <small id="scan-chat-input-help" className="scan-chat-sr-only">
          Shift+Enter — новая строка. Markdown без ссылок и HTML · до 2048 байт UTF-8.
        </small>
        <p id="scan-chat-connection" role="status" aria-label="Состояние подключения чата" aria-live="polite">
          {connectionText}
        </p>
      </form>
      <div className="scan-chat-utilities">
        <div className="scan-chat-info-action">
          <ScanInfoDialog
            title="Данные и использование"
            description="Покрытие отчёта, история и условия чата."
          >
            {needsReadiness ? (
              <section aria-label="Готовность генерации">
                <h4>Готовность генерации</h4>
                {readiness ? (
                  <>
                    <p>
                      {readiness.localReady
                        ? 'Локальная настройка подтверждена. Генерация не проверена.'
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
                    Готовность генерации неизвестна. Историю можно читать независимо; новая отправка запрещена
                    до подтверждения настроек.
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
                    {hasSavedConsent ? (
                      <>
                        <ChatConsentDetails disclosure={disclosure} />
                        <p>
                          Согласие действует для этой версии условий.{' '}
                          <a href="/account#account-chat-consent" className="underline">
                            Согласие в аккаунте
                          </a>
                        </p>
                        <AgreementLink />
                      </>
                    ) : !requiresSavedConsent && !legacyBlocked ? (
                      <p>Согласие действует для указанного провайдера и версии условий.</p>
                    ) : null}
                    <small>Политика чата {context.policyVersion}</small>
                    <p>
                      <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>
                    </p>
                  </>
                ) : null}
              </>
            ) : null}
          </ScanInfoDialog>
        </div>
      </div>
    </section>
  );
}
