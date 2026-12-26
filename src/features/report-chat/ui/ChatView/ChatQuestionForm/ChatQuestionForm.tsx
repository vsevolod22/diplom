import { ArrowUp } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { ChatComposer } from '../../ChatComposer/ChatComposer';
import type { ChatAction } from '../chatViewState';

type Props = {
  editor: Pick<
    ComponentProps<typeof ChatComposer>,
    'textareaRef' | 'value' | 'onChange' | 'invalid' | 'sending' | 'disabled'
  >;
  feedback: string | null;
  noEvidence: boolean;
  legacyBlocked: boolean;
  connectionText: string;
  checkHistory?: ChatAction;
  onSend?: () => void;
  onShowScore?: () => boolean;
};

const noticeId = 'scan-chat-send-help';

export function ChatQuestionForm({
  editor,
  feedback,
  noEvidence,
  legacyBlocked,
  connectionText,
  checkHistory,
  onSend,
  onShowScore,
}: Props) {
  const describedBy = [
    'scan-chat-input-help',
    editor.invalid ? 'scan-chat-input-error' : null,
    noEvidence ? noticeId : null,
    onShowScore ? 'scan-chat-score-help' : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <form
      className="scan-a1__compose"
      aria-label="Отправка вопроса по отчёту"
      onSubmit={(event) => {
        event.preventDefault();

        if (onSend && editor.textareaRef.current) {
          onSend();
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
      {checkHistory ? (
        <div className="scan-chat-error-row">
          <Button
            type="button"
            variant="secondary"
            disabled={checkHistory.disabled}
            onClick={checkHistory.onClick}
          >
            Проверить историю
          </Button>
        </div>
      ) : null}
      <div className="scan-chat-compose-field">
        <ChatComposer {...editor} onSubmit={() => onSend?.()} describedBy={describedBy}>
          <div className="scan-chat-compose-actions">
            <div className="scan-chat-compose-feedback">
              <InlineStatus id="scan-chat-input-error" aria-live="polite">
                {editor.invalid ? feedback : null}
              </InlineStatus>
            </div>
            <button
              className="scan-chat-send"
              type="submit"
              aria-label="Отправить вопрос"
              title="Отправить вопрос"
              aria-describedby={describedBy}
              disabled={!onSend}
            >
              <ArrowUp size={20} strokeWidth={2.5} aria-hidden="true" />
              Отправить вопрос
            </button>
          </div>
        </ChatComposer>
      </div>
      {onShowScore ? (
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
  );
}
