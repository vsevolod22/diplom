import type { SummaryError, SummaryFailureDiagnostic } from '@/shared/api/scans/llmSummaryClient';

type Props = {
  postFailure: SummaryFailureDiagnostic | null;
  capacityError: SummaryError | null;
};

export function SummaryDiagnostics({ postFailure, capacityError }: Props) {
  return (
    <details className="scan-summary-panel__diagnostics">
      <summary>Технические сведения запроса summary</summary>
      {postFailure ? <p>Ответ на POST /llm/summary: HTTP {postFailure.httpStatus}</p> : null}
      {postFailure?.errorCode || capacityError ? (
        <p>Код сервера: {postFailure?.errorCode ?? capacityError?.code}</p>
      ) : null}
      {postFailure?.providerStatus !== undefined ? (
        <p>HTTP провайдера: {postFailure.providerStatus}</p>
      ) : null}
      {postFailure?.providerErrorCode ? <p>Код провайдера: {postFailure.providerErrorCode}</p> : null}
      {postFailure?.providerErrorParam ? <p>Параметр запроса: {postFailure.providerErrorParam}</p> : null}
      {postFailure?.phase && postFailure.reason ? (
        <p>
          Этап и причина: {postFailure.phase} / {postFailure.reason}
        </p>
      ) : null}
      <p>Запрос уже мог быть обработан. Браузер не повторяет отправку автоматически.</p>
      {capacityError ? <p>Сохранённые данные не удалены.</p> : null}
      {postFailure?.phase === 'content' && postFailure.reason === 'invalid_json' ? (
        <p>Эта ошибка не показывает, была ли попытка исправить формат ответа.</p>
      ) : null}
    </details>
  );
}
