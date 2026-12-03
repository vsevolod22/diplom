import type { TranslationReply } from '@/shared/api/scans/advisoryTranslationContract';

type ResultProps = {
  reply: TranslationReply;
  showTranslation: boolean;
  onShowTranslationChange: (show: boolean) => void;
  showTruncatedWarning: boolean;
  showRedactedWarning: boolean;
};

type Props = {
  refresh: { disabled: boolean; onClick: () => void } | null;
  manual: { label: string; onClick: () => void } | null;
  unavailableMessage: string | null;
  waiting: { message: string; onCancel: () => void } | null;
  alertMessage: string | null;
  result: ResultProps | null;
};

export function AdvisoryTranslationPanelView({
  refresh,
  manual,
  unavailableMessage,
  waiting,
  alertMessage,
  result,
}: Props) {
  return (
    <>
      {refresh ? (
        <button type="button" className="scan-a1__link" disabled={refresh.disabled} onClick={refresh.onClick}>
          Обновить условия перевода
        </button>
      ) : null}
      {manual ? (
        <button type="button" className="scan-a1__link" onClick={manual.onClick}>
          {manual.label}
        </button>
      ) : null}
      {unavailableMessage !== null ? <p role="status">{unavailableMessage}</p> : null}
      {waiting ? (
        <>
          <p role="status">{waiting.message}</p>
          <button type="button" className="scan-a1__link" onClick={waiting.onCancel}>
            Отменить ожидание перевода
          </button>
        </>
      ) : null}
      {alertMessage !== null ? <p role="alert">{alertMessage}</p> : null}
      {result ? <TranslationResult {...result} /> : null}
    </>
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
      <p>Машинный перевод на русский · не официальный текст NVD или БДУ. Сверяйте с оригиналом.</p>
      <div role="group" aria-label="Отображение перевода">
        <button
          type="button"
          className="scan-a1__link"
          aria-pressed={!showTranslation}
          onClick={() => onShowTranslationChange(false)}
        >
          Оригинал
        </button>
        <button
          type="button"
          className="scan-a1__link"
          aria-pressed={showTranslation}
          onClick={() => onShowTranslationChange(true)}
        >
          Перевод
        </button>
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
      ) : (
        <p>Показан оригинальный текст источника выше.</p>
      )}
      {showTruncatedWarning ? (
        <p>Исходный текст сокращён; перевод не восстанавливает пропущенное.</p>
      ) : null}
      {showRedactedWarning ? (
        <p>Скрытые поля не переводились и не восстанавливались.</p>
      ) : null}
    </div>
  );
}
