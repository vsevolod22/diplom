import type { MouseEventHandler } from 'react';
import { REMEDIATION_SCANNER_DISCLOSURE, type PaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import type { SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import { Button } from '@/shared/ui/actions/Button';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';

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

export function SummaryConsent({
  freeDisclosure,
  paidProvider,
  showLimits,
  disabled,
  onEnableAutomation,
}: Props) {
  return (
    <div className="scan-summary-panel__consent">
      {freeDisclosure ? (
        <div className="scan-summary-panel__terms" id="scan-summary-provider-terms">
          <details>
            <summary>Условия OpenRouter · $0</summary>
            <h4>
              {freeDisclosure.provider} → {freeDisclosure.providers.join(', ')} · {freeDisclosure.model}
            </h4>
            <p>
              Передаются очищенные находки и покрытие проверок
              {freeDisclosure.data === REMEDIATION_SCANNER_DISCLOSURE
                ? ', имена пакетов, установленные версии и версии исправлений по данным сканеров'
                : ''}
              . Без исходных свидетельств и ключей.
            </p>
            <p>
              Запрет обучения заявлен, но хранение возможно. Согласие действует только для указанных
              провайдера и версии условий.
            </p>
            <p>
              Авторазбор применяется и к новым проверкам. Его можно отключить в{' '}
              <a href="/account#report-preferences-summary">настройках аккаунта</a>.
            </p>
            <AgreementLink />
          </details>
        </div>
      ) : null}
      {showLimits ? (
        <p className="scan-summary-panel__limits">
          <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>
        </p>
      ) : null}
      <Button
        type="button"
        aria-describedby="scan-summary-provider-terms"
        disabled={disabled}
        onClick={onEnableAutomation}
      >
        {paidProvider ? `Включить авторазбор ${paidProvider}` : 'Включить авторазбор'}
      </Button>
    </div>
  );
}
