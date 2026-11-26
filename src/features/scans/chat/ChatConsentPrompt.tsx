import { useState } from 'react';
import type { ChatContext } from '@/shared/api/scans/llmChatContract';
import { REMEDIATION_SCANNER_DISCLOSURE } from '@/shared/api/scans/llmPublicContract';
import { Button } from '@/shared/ui/scan-primitives';

type Disclosure = NonNullable<ChatContext['disclosure']>;

function cost(disclosure: Disclosure) {
  if (disclosure.provider === 'OpenRouter') return 'Тариф провайдера — $0.';
  if (disclosure.provider === 'ModuleAPI') return 'Запрос платный; тариф провайдера не подтверждён.';
  return 'Запрос платный; расчёт расходов — оценка, не счёт.';
}

function retention(disclosure: Disclosure) {
  if (disclosure.retention === 'unknown') return 'Условия хранения и обучения неизвестны.';
  if (disclosure.retention === 'no-storage')
    return 'Отсутствие хранения и обучения заявлено, но не подтверждено.';
  return 'Запрет обучения заявлен, но хранение возможно.';
}

export function ChatConsentDetails({ disclosure }: { disclosure: Disclosure }) {
  return (
    <>
      <p>
        Провайдер получает очищенный вопрос, сохранённые вопросы, принятые решения, процитированные источники
        (включая источники из прошлых отчётов), выбранные текущие находки и полное покрытие проверок
        {disclosure.data === REMEDIATION_SCANNER_DISCLOSURE
          ? ', имена пакетов, установленные и сообщённые исправленные версии'
          : ''}
        . Если позволяет лимит контекста, могут также передаваться прежние ответы ассистента. Исходные
        свидетельства и ключи не отправляются.
      </p>
      {disclosure.provider === 'OpenRouter' ? <p>Маршрут: {disclosure.providers.join(', ')}.</p> : null}
      <p>
        {cost(disclosure)} {retention(disclosure)} Не вводите секреты.
      </p>
    </>
  );
}

export function ChatConsentPrompt({
  disclosure,
  saving,
  saveFailed,
  disabled,
  onAccept,
}: {
  disclosure: Disclosure;
  saving: boolean;
  saveFailed: boolean;
  disabled: boolean;
  onAccept(): void;
}) {
  const [checked, setChecked] = useState(false);
  return (
    <div className="mb-2 grid justify-items-start gap-2 rounded-md border border-border p-3 text-sm">
      <p id="scan-chat-send-help">
        Чат передаёт {disclosure.provider} вопрос, данные отчёта и переписку, включая прежние ответы, если они
        помещаются в контекст. <strong>{cost(disclosure)}</strong> {retention(disclosure)} Не вводите секреты.
      </p>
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
      {saveFailed ? (
        <p role="alert">Не удалось сохранить согласие. Вопрос не отправлен. Попробуйте ещё раз.</p>
      ) : null}
    </div>
  );
}

export function ChatConsentHint({ disclosure }: { disclosure: Disclosure }) {
  return (
    <p id="scan-chat-send-help" className="scan-chat-paid-notice">
      Согласие сохранено · {disclosure.provider}. {cost(disclosure)}{' '}
      {disclosure.retention === 'unknown' ? 'Условия хранения и обучения неизвестны. ' : null}
      Не вводите секреты.{' '}
      <a href="/account#account-chat-consent" className="underline">
        Согласие в аккаунте
      </a>
    </p>
  );
}
