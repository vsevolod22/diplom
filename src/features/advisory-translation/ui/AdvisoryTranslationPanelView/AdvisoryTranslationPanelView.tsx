import { useCallback, useLayoutEffect, useRef } from 'react';
import type { TranslationReply } from '@/shared/api/scans/advisoryTranslationContract';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { Button } from '@/shared/ui/actions/Button';
import './advisory-translation.css';

type ResultProps = {
  reply: TranslationReply;
  showTranslation: boolean;
  onShowTranslationChange: (show: boolean) => void;
  showTruncatedWarning: boolean;
  showRedactedWarning: boolean;
};

type Props = {
  refresh: { disabled: boolean; onClick: () => void } | null;
  manual: (() => void) | null;
  unavailableMessage: string | null;
  waiting: { message: string; onCancel: () => void } | null;
  notice: string | null;
  result: ResultProps | null;
};

export function AdvisoryTranslationPanelView({
  refresh,
  manual,
  unavailableMessage,
  waiting,
  notice,
  result,
}: Props) {
  const refreshButton = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const trackCancel = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => refreshButton.current),
    [trackRemoval],
  );
  useLayoutEffect(() => restoreFocus(!waiting));

  return (
    <div className="advisory-translation">
      {refresh ? (
        <Button
          ref={refreshButton}
          type="button"
          variant="secondary"
          disabled={refresh.disabled}
          onClick={refresh.onClick}
        >
          Обновить условия перевода
        </Button>
      ) : null}
      {manual ? (
        <Button type="button" variant="secondary" onClick={manual}>
          Перевести
        </Button>
      ) : null}
      {unavailableMessage !== null ? <p role="status">{unavailableMessage}</p> : null}
      {waiting ? (
        <>
          <p role="status">{waiting.message}</p>
          <Button ref={trackCancel} type="button" variant="secondary" onClick={waiting.onCancel}>
            Отменить ожидание перевода
          </Button>
        </>
      ) : null}
      {notice !== null ? <p role="status">{notice}</p> : null}
      {result ? <TranslationResult {...result} /> : null}
    </div>
  );
}

function TranslationResult({
  reply,
  showTranslation,
  onShowTranslationChange,
  showTruncatedWarning,
  showRedactedWarning,
}: ResultProps) {
  return (
    <div>
      <p>Машинный перевод. Сверяйте с оригиналом.</p>
      <div role="group" aria-label="Отображение перевода" className="advisory-translation__switch">
        <Button
          type="button"
          variant={showTranslation ? 'secondary' : 'primary'}
          aria-pressed={!showTranslation}
          onClick={() => onShowTranslationChange(false)}
        >
          Оригинал
        </Button>
        <Button
          type="button"
          variant={showTranslation ? 'primary' : 'secondary'}
          aria-pressed={showTranslation}
          onClick={() => onShowTranslationChange(true)}
        >
          Перевод
        </Button>
      </div>
      {showTranslation ? (
        <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {reply.translation.title !== null ? (
            <p>
              <strong>Перевод заголовка: </strong>
              {reply.translation.title}
            </p>
          ) : null}
          {reply.translation.description !== null ? (
            <p>
              <strong>Перевод описания: </strong>
              {reply.translation.description}
            </p>
          ) : null}
          <p>
            {reply.provider} · {reply.model} · {reply.generatedAt}
          </p>
        </div>
      ) : null}
      {showTruncatedWarning ? <p>Исходный текст сокращён.</p> : null}
      {showRedactedWarning ? <p>Скрытые поля не переводились.</p> : null}
    </div>
  );
}
