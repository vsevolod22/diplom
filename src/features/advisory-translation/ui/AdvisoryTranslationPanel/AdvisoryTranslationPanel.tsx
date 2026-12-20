import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { readReportPreferences, useReportPreferences } from '@/shared/api/preferences/reportPreferences';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { Button } from '@/shared/ui/actions/Button';
import {
  useAdvisoryTranslation,
  checkTranslationPreference,
  type AdvisoryTranslationTarget,
  type ScopedAdvisoryTranslation,
} from '../../model/useAdvisoryTranslation';
import { AdvisoryTranslationPanelView } from '../AdvisoryTranslationPanelView/AdvisoryTranslationPanelView';

const ReportScope = createContext<{ status: ScanStatus | null; visible: boolean }>({
  status: null,
  visible: true,
});
export function AdvisoryTranslationScope({
  status,
  visible = true,
  children,
}: {
  status: ScanStatus | null;
  visible?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!status || status.state !== 'completed') {
      return;
    }

    let request: AbortController | undefined;
    function onReturn() {
      request?.abort();
      const source = readReportPreferences();

      if (document.visibilityState !== 'visible' || source.language !== 'ru') {
        return;
      }

      request = new AbortController();
      void checkTranslationPreference(source, request.signal);
    }

    document.addEventListener('visibilitychange', onReturn);

    return () => {
      request?.abort();
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [status]);

  return <ReportScope.Provider value={{ status, visible }}>{children}</ReportScope.Provider>;
}

export function AdvisoryTranslationPanel(props: AdvisoryTranslationTarget) {
  const { status, visible } = useContext(ReportScope);
  const session = useSyncExternalStore(subscribeScanSession, scanSessionKey, scanSessionKey);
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

  return (
    <TranslationScope key={scope} {...props} status={status} preferences={preferences} visible={visible} />
  );
}

function TranslationScope(scope: ScopedAdvisoryTranslation & { visible: boolean }) {
  const { status, vulnerabilityId, assessmentIndex, assessment, visible } = scope;
  const {
    allowed,
    authorized,
    available,
    context,
    ready,
    unavailableMessage,
    pending,
    operation,
    message,
    inlineNotice,
    result,
    showTranslation,
    setShowTranslation,
    refresh,
    translate,
    cancel,
  } = useAdvisoryTranslation(scope);

  useErrorToast(visible && !pending && !inlineNotice ? message : null);

  if (!allowed || !status || status.state !== 'completed') {
    return null;
  }

  return (
    <section
      aria-label={`Перевод ${vulnerabilityId}, источник ${assessment.source}, оценка ${assessmentIndex + 1}`}
      aria-busy={pending}
    >
      {!authorized ? (
        <p>
          Перевод — в <a href="/account#report-preferences-language">настройках аккаунта</a>.
        </p>
      ) : null}
      {ready && context?.disclosure ? (
        <details>
          <summary>Условия перевода · $0</summary>
          <p>
            {context.disclosure.provider} → {context.disclosure.providers.join(', ')} ·{' '}
            {context.disclosure.model}.
          </p>
          <p>Отправляются только заголовок и описание выбранного источника.</p>
          <p>
            {context.disclosure.retention === 'no-storage'
              ? 'Отсутствие хранения и обучения заявлено, но не подтверждено.'
              : 'Запрет обучения заявлен, хранение возможно.'}
          </p>
          <p>Новая отправка разрешена только для показанных условий. Автоматического повтора нет.</p>
          {result ? (
            <Button type="button" variant="secondary" disabled={pending} onClick={refresh}>
              Обновить условия перевода
            </Button>
          ) : null}
        </details>
      ) : null}
      <AdvisoryTranslationPanelView
        refresh={available && !ready ? { disabled: pending, onClick: refresh } : null}
        manual={ready && !pending && !result ? translate : null}
        unavailableMessage={authorized && !pending && !message ? unavailableMessage : null}
        waiting={
          operation !== null
            ? {
                message: operation === 'read' ? 'Проверяем условия перевода…' : 'Готовим перевод…',
                onCancel: cancel,
              }
            : null
        }
        notice={!pending ? (inlineNotice ?? null) : null}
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
