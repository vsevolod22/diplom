import { useState, type ReactNode } from 'react';
import type { ChatContext } from '@/shared/api/scans/llmChatContract';
import { REMEDIATION_SCANNER_DISCLOSURE, SOURCE_SCANNER_DISCLOSURE } from '@/shared/api/scans/llmPublicContract';
import { Button } from '@/shared/ui/actions/Button';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { formatChatProviderCost, formatChatProviderRetention } from '../../model/chatPresentation';

type Disclosure = NonNullable<ChatContext['disclosure']>;

function PaidChatTerms({
  disclosure,
  notice,
  children,
}: {
  disclosure: Disclosure;
  notice: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="scan-chat-paid-notice" id="scan-chat-send-help">{notice}</p>
      <ScanInfoDialog
        title={`Условия чата · ${disclosure.provider}`}
        triggerLabel="Условия запроса"
        description="Какие данные передаются при отправке вопроса."
      >
        <div className="mt-3 space-y-3">
          <p>Модель: {disclosure.model}.</p>
          {children}
          <AgreementLink />
        </div>
      </ScanInfoDialog>
    </div>
  );
}

export function ChatConsentDetails({ disclosure }: { disclosure: Disclosure }) {
  return (
    <>
      <p>
        Передаются очищенный вопрос, сохранённые вопросы и решения, выбранные находки, покрытие проверок
        и процитированные источники, в том числе из прошлых отчётов
        {disclosure.data === REMEDIATION_SCANNER_DISCLOSURE
          ? ', имена пакетов, установленные версии и версии исправлений по данным сканеров'
          : disclosure.data === SOURCE_SCANNER_DISCLOSURE
            ? ', имена пакетов, установленные версии, версии исправлений и краткие описания уязвимостей по данным сканеров'
            : ''}
        . Прежние ответы передаются, если помещаются в контекст. Исходные свидетельства и ключи не отправляются.
      </p>
      {disclosure.provider === 'OpenRouter' ? <p>Маршрут: {disclosure.providers.join(', ')}.</p> : null}
      <p>
        {formatChatProviderCost(disclosure.provider)}{' '}
        {formatChatProviderRetention(disclosure.retention)} Не вводите секреты.
      </p>
    </>
  );
}

export function ChatSendTerms({ disclosure }: { disclosure: Disclosure }) {
  const terms = (
    <p>
      Отправка кнопкой или Enter — согласие на передачу провайдеру {disclosure.provider}
      {disclosure.provider === 'OpenRouter' ? ` (${disclosure.providers.join(', ')})` : ''}:
      очищенный вопрос, история сообщений пользователя и принятые решения, выбранные находки и полное покрытие проверок
      {disclosure.data === REMEDIATION_SCANNER_DISCLOSURE
        ? ', имена пакетов, установленные и сообщённые исправленные версии'
        : disclosure.data === SOURCE_SCANNER_DISCLOSURE
          ? ', имена пакетов, установленные и сообщённые исправленные версии, краткие описания уязвимостей от сканера'
          : ''}.
      Без исходных свидетельств и ключей.{' '}
      {formatChatProviderCost(disclosure.provider)} {formatChatProviderRetention(disclosure.retention)} Не вводите секреты.
    </p>
  );
  if (disclosure.provider === 'OpenRouter') {
    return (
      <details id="scan-chat-send-help" className="scan-chat-paid-notice scan-chat-terms">
        <summary>Отправка в {disclosure.provider} · $0</summary>
        {terms}
        <AgreementLink />
      </details>
    );
  }
  return (
    <PaidChatTerms
      disclosure={disclosure}
      notice={`Отправка кнопкой или Enter — согласие на платный запрос в ${disclosure.provider}.`}
    >
      {terms}
      <p>Согласие действует для указанного провайдера и версии условий.</p>
    </PaidChatTerms>
  );
}

export function ChatConsentPrompt({
  disclosure,
  saving,
  disabled,
  onAccept,
}: {
  disclosure: Disclosure;
  saving: boolean;
  disabled: boolean;
  onAccept(): void;
}) {
  const [checked, setChecked] = useState(false);
  const terms = (
    <>
      <ChatConsentDetails disclosure={disclosure} />
      <p>Согласие действует для этой версии условий. Сохранение согласия не отправляет вопрос.</p>
    </>
  );
  return (
    <div className="mb-2 grid justify-items-start gap-2 rounded-md border border-border p-3 text-sm">
      {disclosure.provider === 'OpenRouter' ? (
        <details className="scan-chat-terms" id="scan-chat-send-help">
          <summary>Условия {disclosure.provider} · $0</summary>
          <p>Модель: {disclosure.model}.</p>
          {terms}
          <AgreementLink />
        </details>
      ) : (
        <PaidChatTerms
          disclosure={disclosure}
          notice={`Платный запрос в ${disclosure.provider}. Сохранение согласия не отправляет вопрос.`}
        >
          {terms}
        </PaidChatTerms>
      )}
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0"
          checked={checked}
          disabled={saving || disabled}
          aria-describedby="scan-chat-send-help"
          onChange={(event) => setChecked(event.target.checked)}
        />
        Согласен на передачу данных для ответов чата
      </label>
      <Button type="button" disabled={!checked || saving || disabled} onClick={onAccept}>
        {saving ? 'Сохраняем…' : 'Сохранить согласие'}
      </Button>
    </div>
  );
}
