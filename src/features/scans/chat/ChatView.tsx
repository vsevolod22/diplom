import { lazy, Suspense } from 'react';
import { ArrowUp, MessageCircle } from 'lucide-react';
import { sameChatBinding, validChatText, type ChatContext, type ChatSource } from '@/shared/api/scans/llmChatContract';

import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { identifierLabel, identifierCountsTotal } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { REMEDIATION_SCANNER_DISCLOSURE } from '@/shared/api/scans/llmPublicContract';
import { Alert, Button } from '@/shared/ui/scan-primitives';
import { ScanInfoDialog } from '@/shared/ui/ScanInfoDialog';

import { ReportRemediation } from '../ReportRemediation';
import type { ReportSourceNavigate } from '../reportSourceNavigation';
import { SafeMarkdown } from '../safeMarkdown';
import { ChatBubble, ChatThinking } from '../ChatConversation';
import { clarifyCitedPackageNames } from '../citedPackageNames';
import { SCAN_CHAT_INPUT_BYTE_LIMIT } from '../scanChatInputFeedback';
import { checkLabels, severityLabels, sourceLabel, coverageLabel, coverageReason, readinessMessages } from './chatPresentation';
import { ChatConsentDetails, ChatConsentPrompt } from './ChatConsentPrompt';
import type { useScanChat } from './useScanChat';

const ChatMarkdownComposer = lazy(() => import('../ChatMarkdownComposer').then(module => ({ default: module.ChatMarkdownComposer })));

type ChatViewProps = ReturnType<typeof useScanChat> & {
  onNavigateSource?: ReportSourceNavigate;
};

function SourceList({
  sources,
  current,
  prefix,
  onNavigate,
  disabled,
}: {
  sources: ChatSource[];
  current: ChatContext;
  prefix: string;
  onNavigate?: ReportSourceNavigate;
  disabled: boolean;
}) {
  return (
    <details className="scan-chat-sources" aria-label="Источники ответа">
      <summary>Источники ({sources.length})</summary>
      <ul>
        {sources.map((source) => (
          <li key={source.finding.findingId} id={`${prefix}-${source.finding.findingId}`} tabIndex={-1}>
            <details className="scan-chat-source">
              <summary>
                <span>{source.finding.check === 'vuln' ? source.finding.cveId : checkLabels[source.finding.check]}</span>
                <span className="scan-chat-source__severity">{severityLabels[source.finding.severity] ?? 'Неизвестна'}</span>
                {!sameChatBinding(source, current) ? <span className="scan-chat-source__historical">Исторический</span> : null}
              </summary>
              <div className="scan-chat-source__body">
                {source.finding.check === 'vuln' ? <p>{sourceLabel(identifierLabel(source.finding.cveId))}</p> : null}
                <p className="scan-chat-source__provenance">
                  {sameChatBinding(source, current)
                    ? 'Подтверждено текущим отчётом, не текстом ИИ.'
                    : 'Исторический источник, не находка текущего отчёта. Переход к текущему образу недоступен.'}
                </p>
            <ReportRemediation source={{ findingId: source.finding.findingId, check: source.finding.check,
              label: source.finding.check === 'vuln' ? source.finding.cveId : checkLabels[source.finding.check], finding: source.finding }}
              onNavigate={onNavigate} disabled={disabled || !sameChatBinding(source, current)} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}


export function ChatView({ status, snapshot, readiness, question, outgoingQuestion, pending,
  message, operation, available, current, refresh, mutate, setQuestion,
  questionInput, chatContent, followLatest, onNavigateSource,
  context, questionFeedback, questionInvalid, needsReadiness,
  generationAllowed, connection, consentKey, consentStatus, acceptConsent, recheckConsent, legacyBlocked }: ChatViewProps) {
  const disclosure = context?.disclosure;
  const requiresSavedConsent = context?.requiresSavedConsent === true;
  const hasSavedConsent = requiresSavedConsent && consentStatus === 'saved';
  const showComposerNotice = legacyBlocked || !disclosure || !hasSavedConsent;
  const noticeId = disclosure || legacyBlocked ? 'scan-chat-send-help' : 'scan-chat-compose-safety';
  const operatorNotice = readinessMessages['configuration-required'];
  const connectionText = connection === readinessMessages['accounting-configuration-required']
    ? operatorNotice : connection;
  const otherBlockers = readiness?.blockers
    .map((blocker) => blocker === 'accounting-configuration-required' ? operatorNotice : readinessMessages[blocker])
    .filter((label) => label !== connectionText) ?? [];
  const feedbackIds = `scan-chat-input-help scan-chat-input-count${questionInvalid ? ' scan-chat-input-error' : ''}`;
  const composerDescription = showComposerNotice ? `${feedbackIds} ${noticeId}` : feedbackIds;
  return (
    <section
      id="scan-report-chat"
      className="scan-a1__chat"
      tabIndex={-1}
      aria-label="Чат по отчёту"
      aria-busy={pending}
      style={{ minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}
    >
      <div className="scan-chat-content" ref={chatContent} onScroll={event => {
        const element = event.currentTarget;
        followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 64;
      }}>

      {['partial', 'failed', 'cancelled'].includes(status.state) ? (
        <p className="scan-chat-report-note">
          Проверка {status.state === 'partial' ? 'частичная' : status.state === 'failed' ? 'с ошибкой' : 'отменена'}: чат использует только сохранённые результаты. Непроверенное — не отсутствие проблем.
        </p>
      ) : null}


      {pending && operation === 'read' && !snapshot ? (
        <div className="scan-chat-skeleton" aria-hidden="true">
          {[0, 1, 2].map(index => <div key={index} className={`scan-chat-skeleton__bubble scan-chat-skeleton__bubble--${index}`}>
            <span /><span /><span />
          </div>)}
        </div>
      ) : null}
      {snapshot && pending && operation === 'read' ? (
        <Alert tone="warning">
          Показана предыдущая подтверждённая история. Данные могут быть устаревшими: обновление ещё не
          завершено. Отправка вопроса и подготовка повтора недоступны до проверки.
        </Alert>
      ) : null}
      {message ? (
        <div className="scan-chat-feedback">
          <Alert role="alert" tone="warning">{message}</Alert>
          {!snapshot && !pending ? (
            <Button type="button" variant="secondary" disabled={!current()} onClick={refresh}>
              Повторить загрузку
            </Button>
          ) : null}
        </div>
      ) : null}
      {snapshot && context ? (
        <>
          {!snapshot.history.turns.length && !outgoingQuestion ? (
            <div className="scan-chat-empty">
              <MessageCircle size={28} aria-hidden="true" />
              <h3>{generationAllowed ? 'Напишите первое сообщение' : 'Сообщений пока нет'}</h3>
            </div>
          ) : null}
          <div className="scan-chat-conversation" aria-label="Переписка">
          {snapshot.history.turns.map((turn) => (
            <article key={turn.id}>
              <ChatBubble direction="outgoing">
              <h5>
                Вопрос{turn.state === 'pending' ? null : ` · ${{
                  completed: 'ответ сохранён',
                  failed: 'ошибка',
                  cancelled: 'отменён',
                  interrupted: 'прерван',
                }[turn.state]}`}
              </h5>
              <SafeMarkdown text={turn.question} />
              </ChatBubble>
              {turn.state === 'completed' ? (
                <ChatBubble direction="incoming">
                  <h5>Ответ · проверьте по источникам</h5>
                  <SafeMarkdown text={clarifyCitedPackageNames(
                    turn.reply.text,
                    turn.reply.sources.map(({ finding }) => finding),
                  )} />
                  <SourceList sources={turn.reply.sources} current={context} prefix={`chat-${turn.id}`}
                                      onNavigate={onNavigateSource ? category => current() && !pending && onNavigateSource(category) : undefined}
                                      disabled={pending} />
                </ChatBubble>
              ) : (
                <div className="scan-chat-turn-status" role="status">
                  <p>{turn.state === 'pending'
                    ? 'Запрос ещё выполняется. Обновите историю позже.'
                    : 'Ответ не подтверждён. Проверьте историю перед повторной отправкой.'}</p>
                  {turn.state !== 'pending' ? (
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
                  {turn.state !== 'pending' ? <small>Только черновик. Повторная отправка — отдельным действием.</small> : null}
                </div>
              )}
            </article>
          ))}
          {outgoingQuestion ? (
            <article key={outgoingQuestion.mutationId} aria-label="Текущий вопрос">
              <ChatBubble direction="outgoing">
                <h5>Вопрос</h5>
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
        {!showComposerNotice ? null : legacyBlocked ? (
          <p id="scan-chat-send-help" className="scan-chat-paid-notice" role="status">
            Сервер не поддерживает проверку сохранённого согласия. История доступна; отправка недоступна.
          </p>
        ) : disclosure && requiresSavedConsent ? (
          consentStatus === 'checking' || consentStatus === 'read-error' ? (
            <div className="mb-2 text-sm">
              <p id="scan-chat-send-help" role="status">
                {consentStatus === 'checking' ? 'Проверяем сохранённое согласие…'
                  : 'Не удалось проверить согласие. Отправка недоступна.'}
              </p>
              {consentStatus === 'read-error' ? (
                <Button type="button" variant="secondary" disabled={!available} onClick={recheckConsent}>
                  Проверить согласие снова
                </Button>
              ) : null}
            </div>
          ) : (
            <ChatConsentPrompt key={consentKey} disclosure={disclosure}
              saving={consentStatus === 'saving'} saveFailed={consentStatus === 'save-error'}
              disabled={!available} onAccept={() => {
                acceptConsent();
                questionInput.current?.focus();
              }} />
          )
        ) : disclosure ? (
          <p id="scan-chat-send-help" className="scan-chat-paid-notice">
            Отправка кнопкой или Enter — согласие на передачу провайдеру {disclosure.provider}
            {disclosure.provider === 'OpenRouter' ? ` (${disclosure.providers.join(', ')})` : ''}:
            очищенный вопрос, история сообщений пользователя и принятые решения, выбранные находки и полное покрытие проверок
            {disclosure.data === REMEDIATION_SCANNER_DISCLOSURE ? ', имена пакетов, установленные и сообщённые исправленные версии' : ''}.
            Без исходных свидетельств и ключей.{' '}
            <strong className="scan-chat-paid-notice__cost">
              {disclosure.provider === 'OpenRouter'
                ? 'Тариф провайдера — $0.'
                : disclosure.provider === 'ModuleAPI'
                  ? 'Запрос платный; тариф провайдера не подтверждён.'
                  : 'Запрос платный; расчёт расходов — оценка, не счёт.'}
            </strong>{' '}
            {disclosure.retention === 'unknown'
              ? 'Условия хранения и обучения неизвестны.'
              : disclosure.retention === 'no-storage'
                ? 'Отсутствие хранения и обучения заявлено, но не подтверждено.'
                : 'Запрет обучения заявлен, но хранение возможно.'}{' '}
            <span>Не вводите секреты</span>.
          </p>
        ) : (
          <p id="scan-chat-compose-safety" className="scan-chat-paid-notice">Не вводите секреты</p>
        )}
        <div className="scan-chat-compose-field">
        <Suspense fallback={<div className="scan-chat-editor-skeleton" role="status" aria-label="Загрузка редактора" />}>
          <ChatMarkdownComposer textareaRef={questionInput} value={pending && operation === 'chat' ? '' : question} onChange={setQuestion} onSubmit={() => mutate('chat')}
            disabled={pending && operation !== 'read' && operation !== 'consent'} invalid={questionInvalid}
            describedBy={composerDescription} />
        </Suspense>
        <div className="scan-chat-compose-actions">

        <button className="scan-chat-send" type="submit" aria-label="Отправить вопрос" title="Отправить вопрос"
          aria-describedby={`${composerDescription} scan-chat-connection`}
          disabled={!available || !generationAllowed || !validChatText(question)}>
          <ArrowUp size={20} strokeWidth={2.5} aria-hidden="true" />
        </button>
        </div>
        </div>
        <p id="scan-chat-input-count" hidden={utf8Bytes(question) < SCAN_CHAT_INPUT_BYTE_LIMIT * 0.9}>
          {utf8Bytes(question)} / {SCAN_CHAT_INPUT_BYTE_LIMIT} байт UTF-8
        </p>
        <p id="scan-chat-input-error" role="status" aria-live="polite" aria-atomic="true">
          {questionInvalid ? questionFeedback : null}
        </p>
        <small id="scan-chat-input-help" className="scan-chat-sr-only">Shift+Enter — новая строка. Markdown без ссылок и HTML · до 2048 байт UTF-8.</small>
        <p id="scan-chat-connection" role="status" aria-label="Состояние подключения чата" aria-live="polite">{connectionText}</p>
      </form>
      <div className="scan-chat-utilities">
      <div className="scan-chat-info-action">
      <ScanInfoDialog title="Данные и использование" description="Открытие окна ничего не отправляет.">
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
                    {[...new Set(otherBlockers)].map((label) => <li key={label}>{label}</li>)}
                  </ul>
                ) : null}
              </>
            ) : (
              <p>
                Готовность генерации неизвестна. Историю можно читать независимо; новая отправка запрещена до
                подтверждения настроек.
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
                    ? `находок всего: ${identifierCountsTotal(status.identifierCounts)}; CVE: ${status.identifierCounts.cve}; Debian TEMP: ${status.identifierCounts.debianTemp}; Debian DLA: ${status.identifierCounts.debianDla ?? 0}`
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
                  . Непроверенное не означает ноль; выполненная проверка не гарантирует безопасность.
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
              История хранится на сервере до отдельно разрешённой операции оператора, без автоматического
              срока удаления. Кэш содержит контекст, не ответы; экономия вызовов провайдера не заявлена.
            </p>
            {disclosure ? (
              <>
                <p>
                  {disclosure.provider} · {disclosure.model}
                  {disclosure.provider === 'OpenRouter' ? ' · регион не ограничен' : ''}.
                </p>
                {requiresSavedConsent ? (
                  <>
                    <ChatConsentDetails disclosure={disclosure} />
                    <p>
                      Сохранённое согласие относится к вашему аккаунту и этой версии условий чата.
                      {hasSavedConsent ? (
                        <>
                          {' '}
                          <a href="/account#account-chat-consent" className="underline">Согласие в аккаунте</a>
                        </>
                      ) : null}
                    </p>
                  </>
                ) : !legacyBlocked ? <p>Согласие действует для указанного провайдера и версии условий.</p> : null}
                <small>Политика чата {context.policyVersion}</small>
                <p><a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a></p>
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
