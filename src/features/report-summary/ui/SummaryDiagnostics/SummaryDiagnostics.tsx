import type { RefCallback } from 'react';
import type { PaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import type { SummaryError, SummaryFailureDiagnostic } from '@/shared/api/scans/llmSummaryClient';
import { Button } from '@/shared/ui/actions/Button';
import { PaidProviderDisclosure } from '../PaidProviderDisclosure/PaidProviderDisclosure';

type Props = {
  postFailure: SummaryFailureDiagnostic | null;
  capacityError: { code: SummaryError['code']; message: string } | null;
  capacityRetry: {
    paidDisclosure: PaidDisclosure | null;
    buttonRef: RefCallback<HTMLButtonElement>;
    onRetry: () => void;
  } | null;
};

export function SummaryDiagnostics({ postFailure, capacityError, capacityRetry }: Props) {
  return (
    <details className="scan-summary-panel__diagnostics">
      <summary>Технические сведения запроса summary</summary>
      {postFailure ? <p>Ответ на POST /llm/summary: HTTP {postFailure.httpStatus}</p> : null}
      {postFailure?.errorCode || capacityError ? (
        <p>Код сервера: {postFailure?.errorCode ?? capacityError?.code}</p>
      ) : null}
      {capacityError ? <p>{capacityError.message}</p> : null}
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
      {postFailure ? <p>
        Проверенный результат не получен. Запрос уже мог быть обработан. Браузер не повторяет POST
        автоматически. Для ModuleAPI сервер может выполнить одну автоматическую попытку исправления
        формата только при content / invalid_json, но не при HTTP-ошибках (включая 429), сетевых или
        других сбоях. Эти сведения не подтверждают, была ли такая попытка. Проверка сохранённого разбора
        через GET не восстанавливает причину этой ошибки.
      </p> : null}
      {capacityRetry ? (
        <div className="scan-summary-panel__capacity-retry">
          <p id="scan-summary-capacity-retry-help">
            Кнопка «Повторить разбор» может отправить новый запрос. Предыдущий запрос уже мог быть обработан.
          </p>
          {capacityRetry.paidDisclosure ? (
            <div id="scan-summary-provider-terms"><PaidProviderDisclosure disclosure={capacityRetry.paidDisclosure} /></div>
          ) : null}
          <Button
            ref={capacityRetry.buttonRef}
            variant="secondary"
            type="button"
            aria-describedby={capacityRetry.paidDisclosure ? 'scan-summary-capacity-retry-help scan-summary-provider-terms' : 'scan-summary-capacity-retry-help'}
            onClick={capacityRetry.onRetry}
          >
            Повторить разбор
          </Button>
        </div>
      ) : null}
    </details>
  );
}
