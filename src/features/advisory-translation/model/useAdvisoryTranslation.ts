import { useEffect, useId, useMemo, useState } from 'react';
import { subscribeScanSession } from '@/shared/api/auth/scanSession';
import { readTranslationPreference } from './translationPreference';
import {
  readReportPreferencesSyncStatus,
  subscribeReportPreferences,
  type ReportPreferences,
} from '@/shared/api/preferences/reportPreferences';
import { reportPreferencesCurrent, reportAutomationMessage } from '@/shared/api/scans/reportAutomation';
import {
  createAdvisoryTranslationClient,
  TranslationError,
  translationErrorMessage,
} from '@/shared/api/scans/advisoryTranslationClient';
import { hasTranslationText, translationContextFence } from '@/shared/api/scans/advisoryTranslationContract';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { runTranslationAttempt, type SavedTranslation } from './translationAttempt';
import {
  assertTranslationStillValid,
  createSnapshotReader,
  type AdvisoryTranslationTarget,
  type Snapshot,
} from './translationSnapshot';
import { useTranslationRequest, type Operation } from './useTranslationRequest';

export type { AdvisoryTranslationTarget } from './translationSnapshot';
export { checkTranslationPreference } from './translationPreference';

export type ScopedAdvisoryTranslation = AdvisoryTranslationTarget & {
  status: ScanStatus | null;
  preferences: ReportPreferences;
};

export function useAdvisoryTranslation({
  status,
  findingId,
  vulnerabilityId,
  assessmentIndex,
  assessment,
  client: providedClient,
  preferences,
}: ScopedAdvisoryTranslation) {
  const panelId = useId();
  const client = useMemo(() => providedClient ?? createAdvisoryTranslationClient(), [providedClient]);
  const current = () => client.current() && reportPreferencesCurrent(preferences, 'translation');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  const [operation, setOperation] = useState<Operation | null>(null);
  const [notice, setNotice] = useState<{ action: Operation; message: string; inline?: true } | null>(null);
  const pending = operation !== null;
  const message = notice?.message;
  const [saved, setSaved] = useState<SavedTranslation | null>(null);
  const [showTranslation, setShowTranslation] = useState(true);
  const { begin, busy, invalidate } = useTranslationRequest(current);
  const allowed = hasTranslationText(assessment);
  const authorized = preferences.authorized && preferences.language === 'ru';
  const available = !!status && status.state === 'completed' && allowed && current() && authorized;
  const { readMetadata, readSnapshot } = createSnapshotReader({
    status,
    client,
    findingId,
    assessmentIndex,
    assessment,
    vulnerabilityId,
    allowed,
    current,
    panelId,
  });

  function clear() {
    invalidate();
    setSnapshot(null);
    setSaved(null);
    setOperation(null);
  }

  async function operate(action: Operation, accepted = snapshot, automate = false) {
    if (
      !available ||
      busy() ||
      !current() ||
      (action !== 'read' &&
        (!accepted?.context.enabled || !accepted.context.policyVersion || !accepted.readiness.localReady))
    ) {
      return;
    }

    const { signal, version, ownsRequest, live, wait, finish } = begin(action);
    setOperation(action);

    if (action !== 'read') {
      setSaved(null);
      setNotice(null);
    }

    let latest: Snapshot | null = null;
    function updateSnapshot(next: Snapshot) {
      latest = next;
      setSnapshot(next);
    }

    async function refreshSnapshot() {
      const next = await readMetadata(signal, automate ? undefined : version);

      if (!live()) {
        return;
      }

      updateSnapshot(next);

      if (saved && translationContextFence(next.context) !== saved.fence) {
        setSaved(null);
      }

      setNotice((previous) => (previous?.action === 'read' ? null : previous));
    }

    try {
      if (action === 'read') {
        await wait(refreshSnapshot());
      } else if (accepted) {
        // Check before claiming an attempt or reusing a cached reply, including when a tab never lost focus.
        if (readReportPreferencesSyncStatus() === 'ready') {
          const confirmed = await wait(readTranslationPreference(preferences, signal));

          if (!live()) {
            return;
          }

          if (!confirmed) {
            setNotice({ action, message: 'Не удалось проверить настройки перевода.' });

            return;
          }
        }

        // Cache only validated replies; source and policy are checked again even on a cache hit.
        const value = await wait(
          runTranslationAttempt({
            action,
            accepted,
            assessment,
            client,
            signal,
            live,
            readSnapshot,
            updateSnapshot,
          }),
        );

        if (!live()) {
          return;
        }

        if (value.fence !== translationContextFence(accepted.context)) {
          throw new TranslationError('STALE');
        }

        const after = await wait(readMetadata(signal));

        if (!live()) {
          return;
        }

        assertTranslationStillValid(after, accepted);

        if (!live()) {
          return;
        }

        setSnapshot(after);
        setSaved(value);
        setShowTranslation(true);
      }
    } catch (error) {
      if (ownsRequest() && current()) {
        setSnapshot(latest ?? (action === 'read' ? null : accepted));

        if (action !== 'read') {
          setSaved(null);
        }

        setNotice({
          action,
          message:
            reportAutomationMessage(error) ??
            translationErrorMessage(error, action === 'read' ? 'read' : 'translate'),
        });
      }
    } finally {
      finish(() => setOperation(null));
    }

    if (action === 'read' && automate && latest && ownsRequest() && authorized && current()) {
      void operate('automatic', latest);
    }
  }

  useEffect(() => {
    // Only opened cards mount this scope. Saved Russian-language authorization permits one attempt.
    const unsubscribePreferences = subscribeReportPreferences(() => {
      if (!reportPreferencesCurrent(preferences, 'translation')) {
        clear();
      }
    });
    const unsubscribe = subscribeScanSession(clear);
    void operate('read', null, true);

    return () => {
      invalidate();
      unsubscribe();
      unsubscribePreferences();
    };
    // The outer key includes the complete source, report and session snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, preferences]);

  const context = snapshot?.context;
  // Hide a previous reply until a fresh read confirms the exact same source and policy.
  const result =
    available && context && saved?.fence === translationContextFence(context) ? saved.reply : null;
  const ready =
    available && !!context?.enabled && !!context.policyVersion && snapshot?.readiness.localReady === true;
  const unavailableMessage = snapshot && !ready && !result ? 'Перевод недоступен' : null;

  function cancel() {
    if (operation === null) {
      return;
    }

    invalidate();
    setSnapshot(null);
    setOperation(null);
    setNotice({
      action: operation,
      inline: true,
      message:
        operation === 'read'
          ? 'Проверка условий остановлена. Запрос на перевод не отправлен.'
          : translationErrorMessage(new TranslationError('ABORTED')),
    });
  }

  return {
    allowed,
    authorized,
    available,
    context,
    ready,
    unavailableMessage,
    pending,
    operation,
    message,
    inlineNotice: notice?.inline ? message : null,
    result,
    showTranslation,
    setShowTranslation,
    refresh: () => void operate('read'),
    translate: () => void operate('manual'),
    cancel,
  };
}
