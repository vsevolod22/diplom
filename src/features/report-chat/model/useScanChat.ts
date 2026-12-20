import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChatConsentError,
  readChatConsent,
  saveChatConsent,
  subscribeChatConsent,
} from '@/shared/api/auth/chatConsent';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  subscribeReportPreferences,
  useReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
import { reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import {
  allowsLegacyChat,
  ChatError,
  createChatClient,
  type ChatClient,
} from '@/shared/api/scans/llmChatClient';
import {
  chatContextFence,
  chatReceiptMatchesProvider,
  sameChatBinding,
  validChatQuestion,
  validChatText,
  verifiedChatSources,
  type ChatContext,
  type ChatReadiness,
} from '@/shared/api/scans/llmChatContract';
import { collectSummarySources, type SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { checkConsent, matchesConsentGrant, type ConsentResult } from './chatConsent';
import {
  invalidatesChatSnapshot,
  needsContextReadiness,
  policyFence,
  readinessMatchesContext,
} from './chatContext';
import {
  CHAT_NO_FUNDS_MESSAGE,
  CHAT_UNAVAILABLE_MESSAGE,
  chatErrorMessage,
  chatPresentation,
  readinessMessages,
  type ChatOperation,
  type ChatRequestPhase,
} from './chatPresentation';
import { chatSnapshotContentError, retainedDecisionSources, type ChatSnapshot } from './chatSnapshot';
import { scanChatInputFeedback } from './scanChatInputFeedback';
import { chatDraftKey, readChatDraft, saveChatDraft } from './chatDraft';

type ScanChatOptions = {
  status: ScanStatus;
  transport?: ScanTransport;
  client?: ChatClient;
  visible: boolean;
  draftScope?: string;
  // Source reports already carry their complete bounded findings. Use this
  // loader instead of image scanner pagination; it must still return every
  // current finding cited by history.
  loadSources?: (signal: AbortSignal) => Promise<SummarySource[]>;
};

type Operation = ChatOperation;
type ConsentCheck = ConsentResult & { key: string; checkRevision: number };
type ChatFeedback = {
  message: string;
  tone: 'error' | 'status';
  interruptedMutationId?: string;
  chatFailure?: { mutationId?: string; recoverable?: boolean };
};

function usageExhausted(usage: ChatSnapshot['usage']) {
  if (!usage?.available) {
    return false;
  }

  return (
    usage.reason === 'exhausted' ||
    usage.admission.status === 'insufficient' ||
    (usage.lifetimeBudget !== undefined && usage.lifetimeBudget.remainingMicros <= 0)
  );
}

type ConsentSaveIntent = { expectedGrantRevision: string | null } | { needsRead: true };

// The caller must remain inside the session/report-keyed ChatScope.
export function useScanChat({
  status,
  transport,
  client: providedClient,
  visible,
  loadSources,
  draftScope,
}: ScanChatOptions) {
  const client = useMemo(() => providedClient ?? createChatClient(scanSession()), [providedClient]);
  const [preferences, setPreferences] = useState(readReportPreferences);
  const preferencesSync = useReportPreferencesSyncStatus();
  const [preferencesRefreshNeeded, setPreferencesRefreshNeeded] = useState(false);
  const current = () => client.current() && reportPreferencesCurrent(preferences);

  const [snapshot, setSnapshot] = useState<ChatSnapshot | null>(null);
  const [readiness, setReadiness] = useState<ChatReadiness | null>(null);
  const publicReport = status.profile === PUBLIC_IMAGE_PROFILE;
  const [draftKey] = useState(() => chatDraftKey(status, draftScope));
  const [question, setQuestion] = useState(() => readChatDraft(draftKey));
  const [visibleText, setVisibleText] = useState<string>();
  function editQuestion(value: string, text?: string) {
    setVisibleText(text);
    setQuestion(value);
  }

  const [outgoing, setOutgoing] = useState<{
    mutationId: string;
    question: string;
    phase: ChatRequestPhase;
  } | null>(null);
  const [decision, setDecision] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pending, setPending] = useState(true);
  const [operation, setOperation] = useState<Operation>('read');
  const [feedback, setFeedback] = useState<ChatFeedback | null>(null);
  const [consentDialogOpen, setConsentDialogOpen] = useState(false);
  const request = useRef<{ controller: AbortController; kind: Operation; sentMutationId?: string } | null>(
    null,
  );
  // Survives a lost POST response or a failed verification GET, but never a session change.
  const submittedChat = useRef<{ mutationId: string; question: string; context: ChatContext } | null>(null);
  useLayoutEffect(() => {
    if (draftKey && client.current()) {
      saveChatDraft(draftKey, pending && operation === 'chat' ? '' : question);
    }
  }, [client, draftKey, operation, pending, question]);
  const generation = useRef(0);
  const questionInput = useRef<HTMLElement | null>(null);
  const chatContent = useRef<HTMLDivElement | null>(null);
  const followLatest = useRef(true);
  const verifiedSources = useRef<{ fence: string; sources: SummarySource[] } | null>(null);
  const [consent, setConsent] = useState<ConsentCheck | null>(null);
  const consentRevision = useRef(0);
  const [consentCheckRevision, setConsentCheckRevision] = useState(0);
  const subject = scanSession().subject;
  const context = snapshot?.context;
  const policyVersion = context?.requiresSavedConsent === true ? context.policyVersion : null;
  const consentKey = subject && policyVersion ? JSON.stringify([subject, policyVersion]) : null;
  const activeConsent =
    consent?.key === consentKey && consent.checkRevision === consentCheckRevision ? consent : null;
  const consentStatus = activeConsent?.status ?? 'checking';
  const legacyBlocked = !!context && context.requiresSavedConsent !== true && !allowsLegacyChat();
  // A read's own invalidation is expected during the initial load.
  const readConsentKey = pending && operation === 'read' ? null : consentKey;
  function setMessage(message: string, chatFailure?: ChatFeedback['chatFailure']) {
    setFeedback({ message, tone: 'error', chatFailure });
  }

  useEffect(() => {
    if (!readConsentKey || !subject || !policyVersion) {
      return;
    }

    const controller = new AbortController();
    const revision = consentCheckRevision;
    const publish = (result: ConsentResult) => {
      if (
        controller.signal.aborted ||
        revision !== consentRevision.current ||
        scanSession().subject !== subject ||
        !client.current() ||
        !reportPreferencesCurrent(preferences)
      ) {
        return;
      }

      setConsent({ key: readConsentKey, checkRevision: revision, ...result });
    };
    void readChatConsent(subject, controller.signal).then(
      (saved) => publish(checkConsent(saved, subject, policyVersion)),
      () => publish({ status: 'read-error' }),
    );

    return () => controller.abort();
  }, [client, consentCheckRevision, policyVersion, preferences, readConsentKey, subject]);

  // The preloaded dialog has no scroll range while hidden. Follow the newest
  // turn on reveal unless the reader has scrolled back to an earlier answer.
  useLayoutEffect(() => {
    const content = chatContent.current;

    if (visible && content && followLatest.current) {
      content.scrollTop = content.scrollHeight;
    }
  }, [visible, snapshot?.history.revision, pending, outgoing?.phase]);

  function recheckConsent() {
    setConsentCheckRevision(++consentRevision.current);
  }

  function invalidate() {
    consentRevision.current++;
    generation.current++;
    verifiedSources.current = null;
    request.current?.controller.abort();
    request.current = null;
  }

  function checkStatus(context: ChatContext) {
    if (
      context.scanId !== status.scanId ||
      context.digest !== status.digest ||
      context.platform !== status.platform
    ) {
      throw new ChatError('STALE');
    }

    if (
      publicReport &&
      (context.findingCount === undefined ||
        context.identifierCounts?.cve !== status.identifierCounts?.cve ||
        context.identifierCounts?.debianTemp !== status.identifierCounts?.debianTemp ||
        (context.identifierCounts?.debianDla ?? 0) !== (status.identifierCounts?.debianDla ?? 0))
    ) {
      throw new ChatError('STALE');
    }
  }

  async function readReadiness(signal: AbortSignal) {
    try {
      const value = await client.readiness(status.scanId, signal);

      if (
        value.scanId !== status.scanId ||
        value.digest !== status.digest ||
        value.platform !== status.platform
      ) {
        throw new ChatError('STALE');
      }

      return value;
    } catch (error) {
      if (
        error instanceof ChatError &&
        ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'STALE', 'ABORTED'].includes(error.code)
      ) {
        throw error;
      }

      if (signal.aborted) {
        throw error;
      }

      // A malformed/offline/timed-out readiness is unknown, never a generation permission; history may still work.
      return null;
    }
  }

  async function readSnapshot(
    signal: AbortSignal,
    observeContext?: (context: ChatContext) => void,
  ): Promise<ChatSnapshot> {
    const context = await client.context(status.scanId, signal);
    checkStatus(context);
    observeContext?.(context);
    const [history, usage, sources] = await Promise.all([
      client.history(context, signal),
      client.usage(context, signal).catch((error) => {
        if (
          error instanceof ChatError &&
          ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'ABORTED', 'TIMEOUT'].includes(error.code)
        ) {
          throw error;
        }

        return null;
      }),
      verifiedSources.current?.fence === policyFence(context)
        ? Promise.resolve(verifiedSources.current.sources)
        : loadSources
          ? loadSources(signal)
          : transport
            ? collectSummarySources(transport, status, signal)
            : Promise.reject(new ChatError('REPORT_UNAVAILABLE')),
    ]);
    const contentError = chatSnapshotContentError(context, history, sources, publicReport);

    if (contentError) {
      throw new ChatError(contentError);
    }

    const after = await client.context(status.scanId, signal);
    observeContext?.(after);

    if (chatContextFence(after) !== chatContextFence(context)) {
      throw new ChatError('STALE');
    }

    // The immutable report binding covers these fully verified scanner pages.
    // Cache only for the current session, report and preferences, after the final fence.
    if (!signal.aborted && current()) {
      verifiedSources.current = { fence: policyFence(context), sources };
    }

    return { context, history, usage, sources };
  }

  async function operate(
    kind: Operation,
    timeoutMs: number,
    action: (signal: AbortSignal, publish: (action: () => void) => void) => Promise<void>,
  ) {
    if (request.current || !current()) {
      return;
    }

    const controller = new AbortController();
    request.current = { controller, kind };
    const version = ++generation.current;
    setOperation(kind);
    setPending(true);
    setOutgoing(null);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const live = () => generation.current === version && !controller.signal.aborted && current();
    const stopped = new Promise<never>((_, reject) =>
      controller.signal.addEventListener(
        'abort',
        () => reject(new ChatError(timedOut ? 'TIMEOUT' : 'ABORTED')),
        { once: true },
      ),
    );
    // The guarded publish callback also fences injected clients that ignore AbortSignal.
    const publish = (value: () => void) => {
      if (live()) {
        value();
      }
    };
    try {
      await Promise.race([action(controller.signal, publish), stopped]);
    } catch (error) {
      if (generation.current === version && current()) {
        setSnapshot(null);
        // A known history outage may retain setup blockers, never a generation permission.
        setReadiness((value) =>
          kind === 'read' &&
          error instanceof ChatError &&
          error.code === 'LLM_HISTORY_UNAVAILABLE' &&
          !value?.localReady
            ? value
            : null,
        );
        setSelectedIds([]);

        if (error instanceof ChatError && ['SESSION', 'ACCESS'].includes(error.code)) {
          setQuestion('');
          setDecision('');
        }

        const message = chatErrorMessage(error, kind);
        setMessage(
          message,
          kind === 'chat' ? { mutationId: request.current?.sentMutationId, recoverable: true } : undefined,
        );
      }
    } finally {
      clearTimeout(timer);
      controller.abort();

      if (generation.current === version) {
        request.current = null;
        setOutgoing(null);
        setPending(false);
      }
    }
  }

  function refresh(preserveNotice = false, historyRecheck = false) {
    if (request.current || !current()) {
      return;
    }

    // Recheck scanner pages too, including same-ID content drift.
    verifiedSources.current = null;
    setReadiness(null);

    if (!preserveNotice) {
      setFeedback(null);
    }

    recheckConsent();
    // Keep only this mounted session/report's last confirmed view while reading.
    // Any contradictory context or failed read clears it; it never authorizes a mutation.
    const previous = snapshot;
    void operate('read', 45_000, async (signal, publish) => {
      const discardPrevious = () =>
        publish(() => {
          setSnapshot(null);
          setSelectedIds([]);
        });
      const observeContext = (value: ChatContext) => {
        if (previous && invalidatesChatSnapshot(previous.context, value)) {
          discardPrevious();
        }
      };
      // Keep setup diagnostics available even if the history-backed context cannot be read.
      let ready = publicReport ? await readReadiness(signal) : null;
      publish(() => setReadiness(ready));

      if (publicReport && !ready) {
        publish(() => setSnapshot(null));
      } else if (publicReport && ready && previous && !readinessMatchesContext(ready, previous.context)) {
        discardPrevious();
      }

      const next = await readSnapshot(signal, observeContext);

      if (!publicReport && needsContextReadiness(publicReport, next.context)) {
        ready = await readReadiness(signal);
        publish(() => setReadiness(ready));
      }

      if (ready && !readinessMatchesContext(ready, next.context)) {
        publish(() => setReadiness(null));

        if (next.context.requiresSavedConsent === true || allowsLegacyChat()) {
          throw new ChatError('STALE');
        }
      }

      let recovered = false;
      publish(() => {
        setSnapshot(next);
        setSelectedIds((ids) => retainedDecisionSources(previous, next, ids));
        const attempt = submittedChat.current;
        const attemptTurn = attempt
          ? next.history.turns.find((t) => t.mutationId === attempt.mutationId)
          : undefined;

        if (attempt) {
          const turn = attemptTurn;

          if (
            turn?.state === 'completed' &&
            turn.question === attempt.question &&
            sameChatBinding(turn.report, attempt.context) &&
            policyFence(next.context) === policyFence(attempt.context) &&
            next.history.epoch === attempt.context.epoch &&
            next.history.revision >= attempt.context.revision + 2 &&
            verifiedChatSources(turn.reply, next.sources)
          ) {
            recovered = true;
            setQuestion((draft) => (draft === attempt.question ? '' : draft));
            setFeedback({ message: 'Ответ восстановлен из истории без повторной отправки.', tone: 'status' });
          }

          if (turn && turn.state !== 'pending') {
            submittedChat.current = null;
          }
        }

        if (preserveNotice) {
          setFeedback((currentFeedback) => {
            if (
              currentFeedback?.interruptedMutationId &&
              next.history.turns.some((turn) => turn.mutationId === currentFeedback.interruptedMutationId)
            ) {
              return null;
            }

            if (recovered) {
              return currentFeedback;
            }

            if (historyRecheck && currentFeedback?.tone === 'error') {
              return null;
            }

            return currentFeedback;
          });
        }
      });
    });
  }

  useEffect(() => {
    let observedPreferences = preferences;
    const preferencesChanged = () => {
      const fresh = readReportPreferences();

      if (fresh === observedPreferences) {
        return;
      }

      observedPreferences = fresh;
      // A submitted question may already be on the server. Keep only the local, unsent draft.
      const submitted = request.current?.sentMutationId;
      invalidate();
      setConsentDialogOpen(false);
      setSnapshot(null);
      setReadiness(null);
      setSelectedIds([]);

      if (submitted) {
        setQuestion('');
      }

      setOutgoing(null);
      setDecision('');
      setPending(false);
      setFeedback((previous) =>
        submitted
          ? { message: 'Вопрос уже мог быть отправлен.', tone: 'status', interruptedMutationId: submitted }
          : previous?.interruptedMutationId
            ? previous
            : null,
      );
      setPreferences(fresh);
      setPreferencesRefreshNeeded(true);
    };
    const unsubscribePreferences = subscribeReportPreferences(preferencesChanged);
    const unsubscribe = subscribeScanSession(() => {
      invalidate();
      submittedChat.current = null;
      setConsentDialogOpen(false);
      setSnapshot(null);
      setReadiness(null);
      setSelectedIds([]);
      setQuestion('');
      setDecision('');
      setFeedback(null);
      setPending(false);
      setPreferencesRefreshNeeded(false);
    });
    const unsubscribeConsent = subscribeChatConsent((changedSubject) => {
      if (subject && changedSubject === subject) {
        recheckConsent();
      }
    });
    preferencesChanged();
    refresh();

    return () => {
      invalidate();
      unsubscribe();
      unsubscribePreferences();
      unsubscribeConsent();
    };
    // The initial GET preloads history. Preference changes are handled separately after invalidation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  useEffect(() => {
    if (
      !preferencesRefreshNeeded ||
      !visible ||
      pending ||
      request.current ||
      !current() ||
      (preferencesSync !== 'ready' && preferencesSync !== 'standalone')
    ) {
      return;
    }

    setPreferencesRefreshNeeded(false);
    refresh(true);
    // Read under the committed preference snapshot; an old operation has already been fenced off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, pending, preferences, preferencesRefreshNeeded, preferencesSync, visible]);

  function openConsentDialog() {
    if (!snapshot || request.current || pending || !current()) {
      return;
    }

    setFeedback(null);
    setConsentDialogOpen(true);
  }

  function closeConsentDialog() {
    setConsentDialogOpen(false);
  }

  function startChat(
    accepted: ChatSnapshot,
    value: string,
    mutationId: string,
    initialConsent: { grantRevision?: string; revision: number },
    consentSave?: ConsentSaveIntent,
  ) {
    followLatest.current = true;
    void operate('chat', 120_000, async (signal, publish) => {
      const showPhase = (phase: ChatRequestPhase) => {
        publish(() => setOutgoing({ mutationId, question: value, phase }));
      };
      // Display the explicit local attempt before preflight, without changing verified history or the retry draft.
      showPhase('checking');

      if (needsContextReadiness(publicReport, accepted.context)) {
        const ready = await readReadiness(signal);
        publish(() => setReadiness(ready));

        if (!ready?.localReady) {
          publish(() => setMessage(CHAT_UNAVAILABLE_MESSAGE, { recoverable: true }));

          return;
        }

        if (!readinessMatchesContext(ready, accepted.context)) {
          throw new ChatError('STALE');
        }
      }

      const needsSavedConsent = accepted.context.requiresSavedConsent === true;

      if (needsSavedConsent && (!subject || !policyVersion || !consentKey)) {
        return;
      }

      const before = await client.context(status.scanId, signal);
      checkStatus(before);

      if (chatContextFence(before) !== chatContextFence(accepted.context) || signal.aborted || !current()) {
        throw new ChatError('STALE');
      }

      if (needsSavedConsent && scanSession().subject !== subject) {
        return;
      }

      let grantRevision: string | undefined;

      if (needsSavedConsent) {
        if (!subject || !policyVersion || !consentKey) {
          return;
        }

        if (consentSave) {
          let expected: string | null =
            'expectedGrantRevision' in consentSave ? consentSave.expectedGrantRevision : null;

          if ('needsRead' in consentSave) {
            let checked: ConsentResult;
            try {
              checked = checkConsent(await readChatConsent(subject, signal), subject, policyVersion);
            } catch {
              if (signal.aborted) {
                return;
              }

              checked = { status: 'read-error' };
            }

            if (checked.status === 'saved') {
              grantRevision = checked.grantRevision;
              publish(() =>
                setConsent({
                  key: consentKey,
                  checkRevision: consentRevision.current,
                  status: 'saved',
                  grantRevision: checked.grantRevision,
                }),
              );
            } else if (checked.status === 'offered' || checked.status === 'save-error') {
              expected = checked.grantRevision;
            } else {
              publish(() => {
                recheckConsent();
                setMessage('Не удалось проверить согласие. Вопрос не отправлен.');
              });

              return;
            }
          }

          if (!grantRevision) {
            try {
              const saved = await saveChatConsent(subject, policyVersion, expected, signal);
              const checked = checkConsent(saved, subject, policyVersion);

              if (checked.status !== 'saved') {
                throw new ChatConsentError('invalid-response');
              }

              grantRevision = checked.grantRevision;
              publish(() =>
                setConsent({
                  key: consentKey,
                  checkRevision: consentRevision.current,
                  status: 'saved',
                  grantRevision: checked.grantRevision,
                }),
              );
            } catch (error) {
              if (signal.aborted) {
                return;
              }

              if (error instanceof ChatConsentError && error.code === 'CHAT_CONSENT_CHANGED') {
                publish(() => {
                  recheckConsent();
                  setMessage('Согласие изменилось. Вопрос не отправлен.');
                });
              } else if (
                error instanceof ChatConsentError &&
                error.code === 'request-failed' &&
                (error.status === undefined || error.status >= 500)
              ) {
                publish(() => {
                  recheckConsent();
                  setMessage('Не удалось подтвердить согласие. Вопрос не отправлен.');
                });
              } else {
                publish(() => setMessage('Не удалось сохранить согласие. Вопрос не отправлен.'));
              }

              return;
            }
          }
        } else {
          let result: ConsentResult;
          try {
            result = checkConsent(await readChatConsent(subject, signal), subject, policyVersion);
          } catch {
            result = { status: 'read-error' };
          }

          if (!matchesConsentGrant(result, initialConsent.grantRevision)) {
            publish(() => {
              if (result.status === 'read-error') {
                setMessage('Не удалось проверить согласие. Вопрос не отправлен.');
              } else {
                setConsent({
                  key: consentKey!,
                  checkRevision: consentRevision.current,
                  ...result,
                });

                if (result.status === 'saved') {
                  setMessage('Согласие изменилось. Вопрос не отправлен.');
                } else {
                  setConsentDialogOpen(true);
                }
              }
            });

            return;
          }

          grantRevision = result.status === 'saved' ? result.grantRevision : undefined;
        }
      }

      if (!consentSave && initialConsent.revision !== consentRevision.current) {
        return;
      }

      const send = async () => {
        try {
          return await client.chat(before, value, mutationId, signal, grantRevision);
        } catch (error) {
          // Recovery reads never repeat a paid POST or turn a typed provider
          // failure into success. Match the exact submitted turn before publication.
          if (signal.aborted || !current() || !(error instanceof ChatError)) {
            throw error;
          }

          // The POST can still be denied after the last GET (e.g. consent revoked in another tab).
          if (needsSavedConsent && ['LLM_CONSENT_REQUIRED', 'ACCESS'].includes(error.code)) {
            throw new ChatError('CHAT_AUTHORIZATION_CHANGED');
          }

          const deliveryFailure =
            ['DELIVERY', 'TIMEOUT'].includes(error.code) || error.generationFailure?.stage === 'publication';
          const terminalFailure =
            !deliveryFailure &&
            [
              'LLM_UNAVAILABLE',
              'LLM_PROVIDER_UNAVAILABLE',
              'LLM_INVALID_RESPONSE',
              'LLM_REQUEST_ABORTED',
              'LLM_PROVIDER_TIMEOUT',
              'LLM_PROVIDER_RATE_LIMITED',
              'LLM_PROVIDER_AUTH_FAILED',
            ].includes(error.code);
          const contextRejected = error.code === 'LLM_CONTEXT_LIMIT';

          if (!deliveryFailure && !terminalFailure && !contextRejected) {
            throw error;
          }

          showPhase('verifying');
          const recovered = await readSnapshot(signal).catch(() => {
            throw error;
          });

          if (contextRejected) {
            if (
              policyFence(recovered.context) !== policyFence(before) ||
              recovered.context.epoch !== before.epoch ||
              recovered.context.pending ||
              recovered.history.revision !== before.revision
            ) {
              throw error;
            }

            publish(() => {
              setSnapshot(recovered);
              setSelectedIds((previous) => retainedDecisionSources(accepted, recovered, previous));
              setMessage(chatErrorMessage(error, 'chat'));
            });

            return null;
          }

          const saved = recovered.history.turns.find((turn) => turn.mutationId === mutationId);

          if (
            deliveryFailure &&
            saved?.state === 'pending' &&
            saved.question === value &&
            sameChatBinding(saved.report, before) &&
            policyFence(recovered.context) === policyFence(before) &&
            recovered.context.epoch === before.epoch &&
            recovered.context.pending &&
            recovered.history.pending?.turnId === saved.id &&
            recovered.history.revision === before.revision + 1
          ) {
            publish(() => {
              setSnapshot(recovered);
              setSelectedIds((previous) => retainedDecisionSources(accepted, recovered, previous));
              setQuestion((draft) => (draft === value ? '' : draft));
            });

            return null;
          }

          if (
            policyFence(recovered.context) !== policyFence(before) ||
            recovered.context.epoch !== before.epoch ||
            recovered.context.pending ||
            recovered.history.epoch !== before.epoch ||
            recovered.history.revision !== before.revision + 2 ||
            !saved ||
            saved.question !== value ||
            !sameChatBinding(saved.report, before)
          ) {
            throw error;
          }

          if (terminalFailure) {
            if (saved.state !== 'failed' && saved.state !== 'cancelled') {
              throw error;
            }

            const failureMessage = chatErrorMessage(error, 'chat');
            publish(() => {
              setSnapshot(recovered);
              setSelectedIds((previous) => retainedDecisionSources(accepted, recovered, previous));
              setMessage(failureMessage, { mutationId, recoverable: true });
            });

            return null;
          }

          if (saved.state !== 'completed' || !verifiedChatSources(saved.reply, recovered.sources)) {
            throw error;
          }

          publish(() => {
            setSnapshot(recovered);
            setQuestion('');
            setSelectedIds((previous) => retainedDecisionSources(accepted, recovered, previous));
            setFeedback({ message: 'Ответ восстановлен из истории без повторной отправки.', tone: 'status' });
          });

          return null;
        }
      };
      showPhase('answering');

      if (request.current?.controller.signal === signal) {
        request.current.sentMutationId = mutationId;
        submittedChat.current = { mutationId, question: value, context: before };
      }

      const result = await send();

      if (!result) {
        if (submittedChat.current?.mutationId === mutationId) {
          submittedChat.current = null;
        }

        return;
      }

      if (signal.aborted || !current()) {
        throw new ChatError('STALE');
      }

      if (
        'reply' in result &&
        (!verifiedChatSources(result.reply, accepted.sources) ||
          !chatReceiptMatchesProvider(result.usage, before))
      ) {
        throw new ChatError('INVALID');
      }

      // No optimistic assistant or decision. Status-only duplicate, ambiguous cancellation and disconnect recover through GET.
      showPhase('verifying');
      const next = await readSnapshot(signal);

      if (
        policyFence(next.context) !== policyFence(accepted.context) ||
        next.history.epoch !== accepted.context.epoch ||
        next.history.revision < result.revision
      ) {
        throw new ChatError('STALE');
      }

      if ('reply' in result) {
        const saved = next.history.turns.find((t) => t.id === result.turnId && t.mutationId === mutationId);

        if (
          !saved ||
          saved.state !== 'completed' ||
          saved.question !== value ||
          !sameChatBinding(saved.report, accepted.context) ||
          next.history.revision !== result.revision ||
          JSON.stringify(saved.reply) !== JSON.stringify(result.reply)
        ) {
          throw new ChatError('INVALID');
        }
      } else if (!('duplicate' in result)) {
        throw new ChatError('INVALID');
      }

      publish(() => {
        setSnapshot(next);
        setSelectedIds((currentIds) => retainedDecisionSources(accepted, next, currentIds));
        submittedChat.current = null;
        setQuestion('');

        if ('duplicate' in result) {
          setFeedback({ message: 'Запрос уже зарегистрирован. История обновлена.', tone: 'status' });
        }
      });
    });
  }

  function mutate(kind: 'chat' | 'decision') {
    const accepted = snapshot;

    if (!accepted || pending || accepted.context.pending || !current()) {
      return;
    }

    if (kind === 'decision') {
      const value = decision;

      if (!validChatText(value)) {
        setMessage(scanChatInputFeedback(value) ?? chatErrorMessage(new ChatError('INPUT')));

        return;
      }

      if (request.current) {
        return;
      }

      setFeedback(null);
      followLatest.current = true;
      const mutationId = crypto.randomUUID();
      const ids = [...selectedIds];
      void operate('decision', 45_000, async (signal, publish) => {
        const before = await client.context(status.scanId, signal);
        checkStatus(before);

        if (chatContextFence(before) !== chatContextFence(accepted.context) || signal.aborted || !current()) {
          throw new ChatError('STALE');
        }

        const result = await client.decision(before, value, ids, mutationId, signal);

        if (signal.aborted || !current()) {
          throw new ChatError('STALE');
        }

        const next = await readSnapshot(signal);

        if (
          policyFence(next.context) !== policyFence(accepted.context) ||
          next.history.epoch !== accepted.context.epoch ||
          next.history.revision < result.revision
        ) {
          throw new ChatError('STALE');
        }

        if (
          !('duplicate' in result) &&
          !next.history.decisions.some((d) => d.mutationId === mutationId && d.text === value)
        ) {
          throw new ChatError('INVALID');
        }

        publish(() => {
          setSnapshot(next);
          setSelectedIds([]);
          setDecision('');

          if ('duplicate' in result) {
            setFeedback({ message: 'Запрос уже зарегистрирован. История обновлена.', tone: 'status' });
          }
        });
      });

      return;
    }

    submitQuestion(accepted, false);
  }

  function submitQuestion(accepted: ChatSnapshot, confirmed: boolean) {
    if (
      !accepted.context.enabled ||
      !accepted.sources.length ||
      legacyBlocked ||
      (accepted.usage?.available &&
        (accepted.usage.reason === 'policy_fault' || accepted.usage.admission.status === 'policy_fault'))
    ) {
      setMessage(CHAT_UNAVAILABLE_MESSAGE, { recoverable: true });

      return;
    }

    if (needsContextReadiness(publicReport, accepted.context) && !readiness?.localReady) {
      setMessage(CHAT_UNAVAILABLE_MESSAGE, { recoverable: true });

      return;
    }

    if (usageExhausted(accepted.usage)) {
      setMessage(CHAT_NO_FUNDS_MESSAGE, { recoverable: true });

      return;
    }

    const value = question;

    if (!validChatQuestion(value)) {
      return;
    }

    if (request.current) {
      return;
    }

    const needsSavedConsent = accepted.context.requiresSavedConsent === true;
    const activeGrant =
      activeConsent?.status === 'saved' && activeConsent.checkRevision === consentRevision.current
        ? activeConsent.grantRevision
        : undefined;

    if (needsSavedConsent && activeGrant === undefined && !confirmed) {
      openConsentDialog();

      return;
    }

    if (needsSavedConsent && (!subject || !policyVersion || !consentKey)) {
      setMessage('Не удалось проверить согласие. Вопрос не отправлен.');

      return;
    }

    let saveIntent: ConsentSaveIntent | undefined;

    if (needsSavedConsent && activeGrant === undefined) {
      saveIntent =
        activeConsent && (activeConsent.status === 'offered' || activeConsent.status === 'save-error')
          ? { expectedGrantRevision: activeConsent.grantRevision }
          : { needsRead: true };
    }

    setFeedback(null);
    startChat(
      accepted,
      value,
      crypto.randomUUID(),
      {
        grantRevision: activeGrant,
        revision: consentRevision.current,
      },
      saveIntent,
    );
  }

  function confirmConsentAndSend() {
    setConsentDialogOpen(false);

    if (
      !consentDialogOpen ||
      !snapshot ||
      pending ||
      snapshot.context.pending ||
      !current() ||
      request.current
    ) {
      return;
    }

    submitQuestion(snapshot, true);
  }

  const presentation = chatPresentation({
    snapshot,
    question,
    visibleText,
    decision,
    pending,
    operation,
    publicReport,
    readiness,
    message: feedback?.message ?? '',
  });
  const available = !!snapshot && !pending && !context?.pending && current();
  const requiresSavedConsent = context?.requiresSavedConsent === true;
  const needsReadiness = presentation.needsReadiness || requiresSavedConsent;
  const generationAllowed =
    !!snapshot?.sources.length &&
    !legacyBlocked &&
    presentation.generationAllowed &&
    (!needsReadiness || readiness?.localReady === true);
  const connection =
    preferencesRefreshNeeded && !pending
      ? preferencesSync === 'error'
        ? 'Настройки отчёта недоступны.'
        : 'Проверяем настройки отчёта…'
      : presentation.connection ||
        (!pending && !context?.pending && needsReadiness && !readiness?.localReady && context?.enabled
          ? readiness?.blockers.length
            ? readinessMessages[readiness.blockers[0]]
            : 'Не удалось проверить готовность чата. Обновите историю позже.'
          : '');
  const outgoingQuestion =
    pending &&
    operation === 'chat' &&
    outgoing &&
    snapshot &&
    current() &&
    !snapshot.history.turns.some((turn) => turn.mutationId === outgoing.mutationId)
      ? outgoing
      : null;

  return {
    ...presentation,
    needsReadiness,
    generationAllowed,
    connection,
    status,
    snapshot,
    readiness,
    question,
    outgoingQuestion,
    decision,
    selectedIds,
    pending,
    feedback,
    operation,
    available,
    current,
    refresh: () => refresh(),
    checkHistory: () => refresh(true, true),
    mutate,
    setQuestion: editQuestion,
    setDecision,
    setSelectedIds,
    questionInput,
    chatContent,
    followLatest,
    consentKey,
    legacyBlocked,
    consentStatus,
    consentDialogOpen,
    openConsentDialog,
    closeConsentDialog,
    confirmConsentAndSend,
  };
}
