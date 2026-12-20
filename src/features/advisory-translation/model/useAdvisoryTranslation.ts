import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { checkRemotePreferenceBaseline } from '@/shared/api/preferences/reportPreferenceBaseline';
import {
  acceptUpdatedReportPreferences,
  readReportPreferencesSyncStatus,
  REPORT_AUTOMATION_REVISION,
  subscribeReportPreferences,
  type ReportPreferences,
} from '@/shared/api/preferences/reportPreferences';
import {
  allowAutomationDisclosure,
  reportPreferencesCurrent,
  ReportAutomationError,
  runReportMetadata,
  reportAutomationKey,
  reportAutomationMessage,
  runReportAutomation,
} from '@/shared/api/scans/reportAutomation';
import {
  createAdvisoryTranslationClient,
  TranslationError,
  translationErrorMessage,
  type AdvisoryTranslationClient,
} from '@/shared/api/scans/advisoryTranslationClient';
import {
  hasTranslationText,
  matchesTranslationFields,
  matchesTranslationSource,
  translationContextFence,
  translationReadinessSchema,
  translationSourceVersion,
  type AdvisoryAssessment,
  type TranslationContext,
  type TranslationIntent,
  type TranslationReply,
  type TranslationReadiness,
} from '@/shared/api/scans/advisoryTranslationContract';
import { sameChatBinding } from '@/shared/api/scans/llmChatContract';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

export type AdvisoryTranslationTarget = {
  findingId: string;
  vulnerabilityId: string;
  assessmentIndex: number;
  assessment: AdvisoryAssessment;
  client?: AdvisoryTranslationClient;
};

export type ScopedAdvisoryTranslation = AdvisoryTranslationTarget & {
  status: ScanStatus | null;
  preferences: ReportPreferences;
};

type Snapshot = {
  context: TranslationContext;
  readiness: TranslationReadiness;
};
type Operation = 'read' | TranslationIntent;

export async function checkTranslationPreference(preferences: ReportPreferences, signal: AbortSignal) {
  if (readReportPreferencesSyncStatus() !== 'ready') {
    return reportPreferencesCurrent(preferences, 'translation');
  }

  const owner = scanSession();
  const baseline = await checkRemotePreferenceBaseline(owner.subject, preferences, signal);

  if (signal.aborted || !reportPreferencesCurrent(preferences, 'translation')) {
    return false;
  }

  if (typeof baseline !== 'object') {
    return baseline === 'same';
  }

  if (baseline.updated.language === 'original') {
    acceptUpdatedReportPreferences(owner, preferences, baseline.updated);

    return false;
  }

  // Changing only automatic summaries does not revoke the translation grant.
  return baseline.updated.revision === preferences.revision;
}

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
  const [saved, setSaved] = useState<{ reply: TranslationReply; fence: string } | null>(null);
  const [showTranslation, setShowTranslation] = useState(true);
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const allowed = hasTranslationText(assessment);
  const authorized = preferences.authorized && preferences.language === 'ru';
  const available = !!status && status.state === 'completed' && allowed && current() && authorized;
  const selection = { findingId, assessmentIndex };

  function invalidate() {
    generation.current++;
    request.current?.abort();
    request.current = null;
  }

  function clear() {
    invalidate();
    setSnapshot(null);
    setSaved(null);
    setOperation(null);
  }

  function readMetadata(signal: AbortSignal, refreshVersion?: number) {
    // An explicit refresh must not rejoin a cancelled read whose queue cleanup is still pending.
    const refresh = refreshVersion === undefined ? null : [panelId, refreshVersion];
    const key = JSON.stringify([
      'translation-metadata',
      status,
      selection,
      vulnerabilityId,
      assessment,
      refresh,
    ]);

    return runReportMetadata(key, signal, readSnapshot);
  }

  async function readSnapshot(signal: AbortSignal): Promise<Snapshot> {
    if (!status || !allowed || signal.aborted || !current()) {
      throw new TranslationError('STALE');
    }

    const [context, rawReadiness, sourceVersion] = await Promise.all([
      client.context(status.scanId, selection, signal),
      client.readiness(status.scanId, signal),
      translationSourceVersion(vulnerabilityId, assessment),
    ]);
    // Validate injected clients too: neither OpenAI nor legacy summary readiness grants translation.
    const readiness = translationReadinessSchema.parse(rawReadiness);

    if (
      context.scanId !== status.scanId ||
      context.findingId !== findingId ||
      context.assessmentIndex !== assessmentIndex ||
      (status.digest !== undefined && context.digest !== status.digest) ||
      (status.platform !== undefined && context.platform !== status.platform) ||
      context.sourceVersion !== sourceVersion ||
      !matchesTranslationSource(context, assessment) ||
      !sameChatBinding(readiness, context)
    ) {
      throw new TranslationError('STALE');
    }

    if (
      context.enabled &&
      (readiness.provider.status === 'unverified-profile' ||
        readiness.provider.model !== context.disclosure?.model ||
        readiness.provider.endpoint !== context.disclosure?.providers[0])
    ) {
      throw new TranslationError('STALE');
    }

    if (context.enabled && !allowAutomationDisclosure(context.disclosure, 'translation')) {
      throw new ReportAutomationError('DISCLOSURE');
    }

    return { context, readiness };
  }

  async function operate(action: Operation, accepted = snapshot, automate = false) {
    if (
      !available ||
      request.current ||
      !current() ||
      (action !== 'read' &&
        (!accepted?.context.enabled || !accepted.context.policyVersion || !accepted.readiness.localReady))
    ) {
      return;
    }

    const controller = new AbortController();
    const version = ++generation.current;
    request.current = controller;
    const live = () => generation.current === version && !controller.signal.aborted && current();
    let timedOut = false;
    const timer = setTimeout(
      () => {
        timedOut = true;
        controller.abort();
      },
      action === 'read' ? 45_000 : 120_000,
    );
    const stopped = new Promise<never>((_, reject) =>
      controller.signal.addEventListener(
        'abort',
        () => reject(new TranslationError(timedOut ? 'TIMEOUT' : 'ABORTED')),
        { once: true },
      ),
    );
    setOperation(action);

    if (action !== 'read') {
      setSaved(null);
      setNotice(null);
    }

    let latest: Snapshot | null = null;
    let validated: TranslationReply | null = null;
    const run = async () => {
      // Mutation tasks already own a queue slot; passive snapshots must acquire one first.
      const before = await (action === 'read'
        ? readMetadata(controller.signal, automate ? undefined : version)
        : readSnapshot(controller.signal));

      if (!live()) {
        return;
      }

      latest = before;
      setSnapshot(before);

      if (action === 'read') {
        if (saved && translationContextFence(before.context) !== saved.fence) {
          setSaved(null);
        }

        setNotice((previous) => (previous?.action === 'read' ? null : previous));

        return;
      }

      if (
        !accepted ||
        translationContextFence(before.context) !== translationContextFence(accepted.context)
      ) {
        throw new TranslationError('STALE');
      }

      if (!before.readiness.localReady || !before.context.enabled || !before.context.policyVersion) {
        throw new TranslationError('LLM_CONFIGURATION_UNAVAILABLE');
      }

      if (!live()) {
        throw new TranslationError('STALE');
      }

      const reply = await client.translate(
        before.context,
        { accepted: true, policyVersion: before.context.policyVersion },
        action,
        controller.signal,
      );

      if (!live()) {
        return;
      }

      if (!matchesTranslationFields(reply, assessment)) {
        throw new TranslationError('INVALID');
      }

      const after = await readSnapshot(controller.signal);

      if (!live()) {
        return;
      }

      latest = after;
      setSnapshot(after);

      if (
        !after.readiness.localReady ||
        translationContextFence(after.context) !== translationContextFence(before.context)
      ) {
        throw new TranslationError('STALE');
      }

      validated = reply;
    };
    try {
      if (action === 'read') {
        await Promise.race([run(), stopped]);
      } else if (accepted) {
        // Check before claiming an attempt or reusing a cached reply, including when a tab never lost focus.
        if (readReportPreferencesSyncStatus() === 'ready') {
          const confirmed = await Promise.race([
            runReportMetadata(
              JSON.stringify([
                'translation-preferences',
                preferences.language,
                preferences.autoSummary,
                preferences.revision,
              ]),
              controller.signal,
              (signal) => checkTranslationPreference(preferences, signal),
            ),
            stopped,
          ]);

          if (!live()) {
            return;
          }

          if (!confirmed) {
            setNotice({ action, message: 'Не удалось проверить настройки перевода.' });

            return;
          }
        }

        const key = reportAutomationKey(
          'translation',
          REPORT_AUTOMATION_REVISION,
          JSON.stringify([
            accepted.context.scanId,
            accepted.context.digest,
            accepted.context.platform,
            accepted.context.reportVersion,
            accepted.context.policyVersion,
            accepted.context.findingId,
            accepted.context.assessmentIndex,
            accepted.context.sourceVersion,
            'ru',
          ]),
        );
        // Cache only validated replies; source and policy are checked again even on a cache hit.
        const value = await Promise.race([
          runReportAutomation(
            key,
            controller.signal,
            async () => {
              await run();

              if (!live() || !validated) {
                throw new TranslationError('STALE');
              }

              return { reply: validated, fence: translationContextFence(accepted.context) };
            },
            action === 'manual',
          ),
          stopped,
        ]);

        if (!live()) {
          return;
        }

        if (value.fence !== translationContextFence(accepted.context)) {
          throw new TranslationError('STALE');
        }

        const after = await Promise.race([readMetadata(controller.signal), stopped]);

        if (!live()) {
          return;
        }

        if (
          !after.readiness.localReady ||
          translationContextFence(after.context) !== translationContextFence(accepted.context)
        ) {
          throw new TranslationError('STALE');
        }

        if (!live()) {
          return;
        }

        setSnapshot(after);
        setSaved(value);
        setShowTranslation(true);
      }
    } catch (error) {
      if (generation.current === version && current()) {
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
      clearTimeout(timer);

      if (generation.current === version) {
        request.current = null;
        setOperation(null);
      }

      controller.abort();
    }

    if (
      action === 'read' &&
      automate &&
      latest &&
      generation.current === version &&
      authorized &&
      current()
    ) {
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
