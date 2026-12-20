import {
  LEGACY_SCANNER_DISCLOSURE,
  type PaidDisclosure as Disclosure,
} from '@/shared/api/scans/llmPublicContract';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';

type Props = { disclosure: Disclosure & { lifetimeUserCostMicros?: number } };

export function PaidProviderDisclosure({ disclosure }: Props) {
  return <PaidProviderDisclosureContent disclosure={disclosure} />;
}

export function PaidSummaryTerms({ disclosure, showConsent = false }: Props & { showConsent?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="scan-summary-panel__limits" id="scan-summary-provider-terms">
        Платный запрос в {disclosure.provider}.
        {showConsent ? ' Авторазбор применяется и к новым проверкам.' : null}
      </p>
      <ScanInfoDialog
        title={`Условия платного запроса · ${disclosure.provider}`}
        triggerLabel="Условия запроса"
        description="Какие данные передаются при ИИ-разборе отчёта."
      >
        <div className="mt-3 space-y-3 [&>.scan-ai-disclosure]:space-y-2">
          <PaidProviderDisclosure disclosure={disclosure} />
          <p>
            {disclosure.provider === 'ModuleAPI' ? 'Тариф не подтверждён. ' : null}
            Расходы — оценка, не счёт.
          </p>
          {showConsent ? (
            <p>
              Авторазбор применяется и к новым проверкам. Его можно отключить в{' '}
              <a href="/account#report-preferences-summary" className="underline">
                настройках аккаунта
              </a>
              .
            </p>
          ) : null}
          <AgreementLink />
        </div>
      </ScanInfoDialog>
    </div>
  );
}

/** Consent still describes external data handling; account limits live in the profile. */
export function PaidProviderDisclosureContent({ disclosure, chat = false }: Props & { chat?: boolean }) {
  return (
    <div className="scan-ai-disclosure" aria-label={`Условия ${disclosure.provider}`}>
      <div className="scan-ai-disclosure__heading">
        {disclosure.provider} · {disclosure.model}
      </div>
      <p className="scan-ai-disclosure__data">
        Передаются очищенные находки и покрытие проверок
        {disclosure.data === LEGACY_SCANNER_DISCLOSURE
          ? ''
          : ', имена пакетов, установленные версии и версии исправлений по данным сканеров'}
        {chat ? ', вопрос, история пользовательских сообщений и принятые решения' : ''}. Без исходных
        свидетельств и ключей.
      </p>
      <p className="scan-ai-disclosure__privacy">
        {disclosure.provider === 'ModuleAPI'
          ? 'Условия хранения и обучения неизвестны.'
          : 'Запрет обучения заявлен, хранение возможно (ZDR не подтверждён).'}{' '}
        Согласие действует только для указанных провайдера и версии условий.
      </p>
      {disclosure.provider === 'ModuleAPI' && !chat ? (
        <p className="scan-ai-disclosure__requests">
          До двух запросов на разбор: второй возможен только при неверном JSON в ответе. Каждый запрос
          учитывается отдельно. Браузер не повторяет отправку автоматически.
        </p>
      ) : null}
    </div>
  );
}
