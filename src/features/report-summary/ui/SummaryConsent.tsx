import type { MouseEventHandler } from 'react';
import { REMEDIATION_SCANNER_DISCLOSURE, type PaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import type { SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import { Button } from '@/shared/ui/scan-primitives';

type FreeDisclosure = Pick<
  Extract<SummaryContext['disclosure'], { provider: 'OpenRouter' }>,
  'provider' | 'providers' | 'model' | 'data'
>;

type Props = {
  freeDisclosure: FreeDisclosure | null;
  paidProvider: PaidDisclosure['provider'] | undefined;
  showLimits: boolean;
  disabled: boolean;
  onEnableAutomation: MouseEventHandler<HTMLButtonElement>;
};

export function SummaryConsent({ freeDisclosure, paidProvider, showLimits, disabled, onEnableAutomation }: Props) {
  return (
    <div className="scan-summary-panel__consent">
      {freeDisclosure ? (
        <div className="scan-summary-panel__terms" id="scan-summary-provider-terms">
          <h4>{freeDisclosure.provider} → {freeDisclosure.providers.join(', ')} · {freeDisclosure.model}</h4>
          <p>
            Провайдеру передаются очищенные находки и покрытие проверок
            {freeDisclosure.data === REMEDIATION_SCANNER_DISCLOSURE
              ? ', имена пакетов, установленные и сообщённые исправленные версии'
              : ''}. Без исходных свидетельств и ключей.
          </p>
          <p>
            Тариф запроса у провайдера — $0. Запрет обучения заявлен, но хранение возможно.
            Согласие относится только к указанным провайдеру и условиям.
          </p>
        </div>
      ) : null}
      <p id="scan-summary-send-help">
        Включение разрешает авторазбор только для показанных {paidProvider ?? 'OpenRouter'} и
        условий, в том числе для следующих проверок. Его можно отключить в <a href="/account">настройках аккаунта</a>.
      </p>
      {showLimits ? (
        <p className="scan-summary-panel__limits">
          <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>
        </p>
      ) : null}
      <Button
        type="button"
        aria-describedby="scan-summary-provider-terms scan-summary-send-help"
        disabled={disabled}
        onClick={onEnableAutomation}
      >
        {paidProvider ? `Включить авторазбор ${paidProvider}` : 'Включить авторазбор'}
      </Button>
    </div>
  );
}
