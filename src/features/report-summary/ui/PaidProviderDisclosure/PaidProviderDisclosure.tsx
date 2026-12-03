import {
  LEGACY_SCANNER_DISCLOSURE,
  type PaidDisclosure as Disclosure,
} from '@/shared/api/scans/llmPublicContract';

type Props = { disclosure: Disclosure & { lifetimeUserCostMicros?: number } };

export function PaidProviderDisclosure({ disclosure }: Props) {
  return <PaidProviderDisclosureContent disclosure={disclosure} />;
}

/** Consent still describes external data handling; account limits live in the profile. */
export function PaidProviderDisclosureContent({ disclosure, chat = false }: Props & { chat?: boolean }) {
  return (
    <div className="scan-ai-disclosure" aria-label={`Условия ${disclosure.provider}`}>
      <div className="scan-ai-disclosure__heading">Условия передачи данных · {disclosure.provider}</div>
      <p className="scan-ai-disclosure__data">
        {disclosure.provider} · {disclosure.model}. Внешнему провайдеру передаются очищенные находки и
        покрытие проверок
        {disclosure.data === LEGACY_SCANNER_DISCLOSURE
          ? ''
          : ', имена пакетов, установленные и сообщённые исправленные версии'}
        {chat ? ', вопрос, история пользовательских сообщений и принятые решения' : ''}. Без исходных
        свидетельств и ключей.
      </p>
      <p className="scan-ai-disclosure__privacy">
        {disclosure.provider === 'ModuleAPI'
          ? 'Условия хранения и использования данных для обучения неизвестны; отсутствие хранения и Zero Data Retention (ZDR) не подтверждены. Название модели у стороннего провайдера не гарантирует эквивалентности прямому OpenAI.'
          : 'Провайдер заявляет запрет обучения (no-training), но данные могут сохраняться: ZDR не подтверждён.'}{' '}
        Декларация и одобрение оператора не доказывают соблюдение приватности. Согласие действует только для
        показанных провайдера и версии условий.
      </p>
      {disclosure.provider === 'ModuleAPI' && !chat ? (
        <p className="scan-ai-disclosure__requests">
          Для ИИ-разбора ModuleAPI сервер может выполнить не более 1 автоматической попытки исправления
          формата — только при content / invalid_json, не при HTTP-ошибках (включая 429), сетевых или других
          сбоях. На один разбор возможно до 2 запросов к ModuleAPI, каждый учитывается отдельно. Браузер не
          повторяет POST автоматически. Новая версия политики требует нового согласия; прежнее согласие не
          действует.
        </p>
      ) : null}
    </div>
  );
}
