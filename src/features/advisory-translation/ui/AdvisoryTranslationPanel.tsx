import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { useReportPreferences } from '@/shared/api/preferences/reportPreferences';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import {
  useAdvisoryTranslation,
  type AdvisoryTranslationTarget,
  type ScopedAdvisoryTranslation,
} from '../model/useAdvisoryTranslation';
import { AdvisoryTranslationPanelView } from './AdvisoryTranslationPanelView';

const ReportScope = createContext<ScanStatus | null>(null);
export function AdvisoryTranslationScope({
  status,
  children,
}: {
  status: ScanStatus | null;
  children: ReactNode;
}) {
  return <ReportScope.Provider value={status}>{children}</ReportScope.Provider>;
}
const sessionKey = () => JSON.stringify(scanSession());

export function AdvisoryTranslationPanel(props: AdvisoryTranslationTarget) {
  const status = useContext(ReportScope);
  const session = useSyncExternalStore(subscribeScanSession, sessionKey, sessionKey);
  const preferences = useReportPreferences();
  // Reset before rendering another owner, preference, report, source slot or original text.
  const scope = JSON.stringify([
    session,
    preferences,
    status,
    props.findingId,
    props.vulnerabilityId,
    props.assessmentIndex,
    props.assessment,
  ]);
  return <TranslationScope key={scope} {...props} status={status} preferences={preferences} />;
}

function TranslationScope(scope: ScopedAdvisoryTranslation) {
  const { status, vulnerabilityId, assessmentIndex, assessment } = scope;
  const {
    allowed,
    authorized,
    available,
    context,
    ready,
    snapshotUnavailable,
    pending,
    operation,
    message,
    result,
    showTranslation,
    setShowTranslation,
    refresh,
    translate,
    cancel,
  } = useAdvisoryTranslation(scope);

  if (!allowed || !status || status.state !== 'completed') return null;
  return (
    <section
      aria-label={`Перевод ${vulnerabilityId}, источник ${assessment.source}, оценка ${assessmentIndex + 1}`}
      aria-busy={pending}
    >
      {!authorized ? (
        <p>Перевод на русский можно включить в <a href="/account">настройках аккаунта</a>.</p>
      ) : null}
      {ready && context?.disclosure ? (
        <details>
          <summary>Условия перевода</summary>
          <p>{context.disclosure.provider} · {context.disclosure.model} · {context.disclosure.providers.join(', ')}.</p>
          <p>Отправляются только заголовок и описание выбранного источника, не отчёт и не чат.</p>
          <p>
            {context.disclosure.retention === 'no-storage'
              ? 'Без хранения и обучения'
              : 'Без обучения (no-training); отсутствие хранения не заявлено, это не ZDR; запросы могут сохраняться'}{' '}
            — декларация провайдера, не доказательство соблюдения.
          </p>
        </details>
      ) : null}
      <AdvisoryTranslationPanelView
        refresh={available ? { disabled: pending, onClick: refresh } : null}
        manual={
          ready && !pending && !result
            ? { label: message ? 'Повторить перевод' : 'Перевести', onClick: translate }
            : null
        }
        unavailableMessage={
          authorized && !pending && !message && snapshotUnavailable
            ? result
              ? 'Новый перевод недоступен. Доступен ранее полученный перевод.'
              : 'Перевод недоступен. Показан оригинал.'
            : null
        }
        waiting={
          operation !== null
            ? {
                message: operation === 'read' ? 'Проверяем условия перевода…' : 'Готовим перевод…',
                onCancel: cancel,
              }
            : null
        }
        alertMessage={!pending && message ? message : null}
        result={
          result
            ? {
                reply: result,
                showTranslation,
                onShowTranslationChange: setShowTranslation,
                showTruncatedWarning:
                  assessment.title.state === 'truncated' || assessment.description.state === 'truncated',
                showRedactedWarning: assessment.title.redacted || assessment.description.redacted,
              }
            : null
        }
      />
    </section>
  );
}
