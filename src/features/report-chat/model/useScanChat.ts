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
import { validChatQuestion, validChatText, type ChatReadiness } from '@/shared/api/scans/llmChatContract';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { checkConsent, type ConsentResult } from './chatConsent';
import { needsContextReadiness, readinessMatchesContext } from './chatContext';
import { chatDraftKey, readChatDraft, saveChatDraft } from './chatDraft';
import { createChatHistoryReader, type VerifiedChatSources } from './chatHistoryReader';
import {
  CHAT_UNAVAILABLE_MESSAGE,
  chatErrorMessage,
  chatPresentation,
  readinessMessages,
  type ChatOperation,
  type ChatRequestPhase,
} from './chatPresentation';
import { checkChatReceipt, checkSavedDecision, checkSavedReply, sendChatAttempt } from './chatResponses';
import type { ChatSnapshot } from './chatSnapshot';
import {
  afterConsentRead,
  chatSubmissionBlocker,
  consentForSend,
  consentSaveFailure,
  type ConsentCheck,
  type ConsentDecision,
  type ConsentIntent,
  type ConsentStep,
} from './chatSubmission';
import { createChatTransitions, type ChatFeedback, type HistoryRefresh } from './chatTransitions';
import { scanChatInputFeedback } from './scanChatInputFeedback';
import type { SubmittedChat } from './scanChatRecovery';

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

type SendConsent = { subject: string; policyVersion: string; key: string; intent: ConsentIntent };
type ChatRequest = { controller: AbortController; kind: ChatOperation; sentMutationId?: string };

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
  const [operation, setOperation] = useState<ChatOperation>('read');
  const [feedback, setFeedback] = useState<ChatFeedback | null>(null);
  const [consentDialogOpen, setConsentDialogOpen] = useState(false);
  const request = useRef<ChatRequest | null>(null);
  // Survives a lost POST response or a failed verification GET, but never a session change.
  const submittedChat = useRef<SubmittedChat | null>(null);
  useLayoutEffect(() => {
    if (draftKey && client.current()) {
      saveChatDraft(draftKey, pending && operation === 'chat' ? '' : question);
    }
  }, [client, draftKey, operation, pending, question]);
  const generation = useRef(0);
  const questionInput = useRef<HTMLElement | null>(null);
  const chatContent = useRef<HTMLDivElement | null>(null);
  const followLatest = useRef(true);
  const verifiedSources = useRef<VerifiedChatSources | null>(null);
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
  const history = createChatHistoryReader({
    client,
    status,
    transport,
    loadSources,
    verifiedSources,
    current,
  });
  const { publicReport } = history;
  const transitions = createChatTransitions({
    setSnapshot,
    setReadiness,
    setSelectedIds,
    setQuestion,
    setDecision,
    setFeedback,
  });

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

  async function operate(
    kind: ChatOperation,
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
        transitions.failed(kind, error, request.current?.sentMutationId);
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

  function refresh(mode: HistoryRefresh = 'reload') {
    if (request.current || !current()) {
      return;
    }

    // Recheck scanner pages too, including same-ID content drift.
    verifiedSources.current = null;
    setReadiness(null);

    if (mode === 'reload') {
      setFeedback(null);
    }

    recheckConsent();
    void operate('read', 45_000, (signal, publish) =>
      history.synchronize(signal, snapshot, {
        readiness: (ready) => publish(() => setReadiness(ready)),
        discard: (reason) => publish(() => transitions.discard(reason)),
        accept: (next) =>
          publish(() => {
            const settled = transitions.refreshed(snapshot, next, submittedChat.current, mode);

            if (settled) {
              submittedChat.current = null;
            }
          }),
      }),
    );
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
      transitions.resetReport(submitted ? 'clear' : 'keep');
      setOutgoing(null);
      setPending(false);
      transitions.interrupted(submitted);
      setPreferences(fresh);
      setPreferencesRefreshNeeded(true);
    };
    const unsubscribePreferences = subscribeReportPreferences(preferencesChanged);
    const unsubscribe = subscribeScanSession(() => {
      invalidate();
      submittedChat.current = null;
      setConsentDialogOpen(false);
      transitions.resetReport('clear');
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
    refresh('preferences');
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

  function applyConsentDecision(key: string, outcome: ConsentDecision) {
    if (outcome.action === 'failed') {
      if (outcome.recheck) {
        recheckConsent();
      }

      transitions.message(chatErrorMessage(new ChatError(outcome.code)));

      return;
    }

    setConsent({ key, checkRevision: consentRevision.current, ...outcome.result });

    if (outcome.action === 'changed') {
      if (outcome.result.status === 'saved') {
        transitions.message(chatErrorMessage(new ChatError('CONSENT_CHANGED')));
      } else {
        setConsentDialogOpen(true);
      }
    }
  }

  function startChat(accepted: ChatSnapshot, authorization: SendConsent | null) {
    const mutationId = crypto.randomUUID();
    const initialRevision = consentRevision.current;
    followLatest.current = true;
    void operate('chat', 120_000, async (signal, publish) => {
      const showPhase = (phase: ChatRequestPhase) => {
        publish(() => setOutgoing({ mutationId, question, phase }));
      };
      // Display the explicit local attempt before preflight, without changing verified history or the retry draft.
      showPhase('checking');

      if (needsContextReadiness(publicReport, accepted.context)) {
        const ready = await history.readReadiness(signal);
        publish(() => setReadiness(ready));

        if (!ready?.localReady) {
          publish(() => transitions.message(CHAT_UNAVAILABLE_MESSAGE, { recoverable: true }));

          return;
        }

        if (!readinessMatchesContext(ready, accepted.context)) {
          throw new ChatError('STALE');
        }
      }

      const before = await client.context(status.scanId, signal);
      history.checkBeforeMutation(before, accepted.context, signal);
      let grantRevision: string | undefined;

      if (authorization) {
        const { subject, policyVersion, intent, key } = authorization;

        if (scanSession().subject !== subject) {
          return;
        }

        let step: ConsentStep;

        if (intent.action === 'save') {
          step = intent;
        } else {
          let result: ConsentResult;
          try {
            result = checkConsent(await readChatConsent(subject, signal), subject, policyVersion);
          } catch {
            if (signal.aborted) {
              return;
            }

            result = { status: 'read-error' };
          }

          step = afterConsentRead(intent, result);
        }

        if (step.action === 'save') {
          try {
            const saved = await saveChatConsent(subject, policyVersion, step.expected, signal);
            const checked = checkConsent(saved, subject, policyVersion);

            if (checked.status !== 'saved') {
              throw new ChatConsentError('invalid-response');
            }

            step = { action: 'granted', result: checked };
          } catch (error) {
            if (signal.aborted) {
              return;
            }

            step = consentSaveFailure(error);
          }
        }

        const outcome = step;

        if (outcome.action !== 'granted' || intent.action !== 'verify') {
          publish(() => applyConsentDecision(key, outcome));
        }

        if (outcome.action !== 'granted') {
          return;
        }

        grantRevision = outcome.result.grantRevision;
      }

      // Saving a grant invalidates its own read. All other sends require the original revision.
      if (
        (!authorization || authorization.intent.action === 'verify') &&
        initialRevision !== consentRevision.current
      ) {
        return;
      }

      showPhase('answering');
      const attempt: SubmittedChat = { mutationId, question, context: before };

      if (request.current?.controller.signal === signal) {
        request.current.sentMutationId = mutationId;
        submittedChat.current = attempt;
      }

      const result = await sendChatAttempt(attempt, grantRevision, {
        client,
        signal,
        current,
        readSnapshot: history.readSnapshot,
        onVerifying: () => showPhase('verifying'),
        onRecovered: (recovery) => publish(() => transitions.recovered(accepted, attempt, recovery)),
      });

      if (!result) {
        if (submittedChat.current?.mutationId === mutationId) {
          submittedChat.current = null;
        }

        return;
      }

      if (signal.aborted || !current()) {
        throw new ChatError('STALE');
      }

      checkChatReceipt(result, before, accepted);
      showPhase('verifying');
      const next = await history.readSnapshot(signal);
      checkSavedReply(accepted.context, next, attempt, result);
      publish(() => {
        transitions.confirmed(accepted, next, 'chat', 'duplicate' in result);
        submittedChat.current = null;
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
        transitions.message(scanChatInputFeedback(value) ?? chatErrorMessage(new ChatError('INPUT')));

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
        history.checkBeforeMutation(before, accepted.context, signal);
        const result = await client.decision(before, value, ids, mutationId, signal);

        if (signal.aborted || !current()) {
          throw new ChatError('STALE');
        }

        const next = await history.readSnapshot(signal);
        checkSavedDecision(accepted.context, next, mutationId, value, result);
        publish(() => transitions.confirmed(accepted, next, 'decision', 'duplicate' in result));
      });

      return;
    }

    submitQuestion(accepted, false);
  }

  function submitQuestion(accepted: ChatSnapshot, confirmed: boolean) {
    const blocker = chatSubmissionBlocker(accepted, publicReport, legacyBlocked, readiness);

    if (blocker) {
      transitions.message(blocker, { recoverable: true });

      return;
    }

    if (!validChatQuestion(question) || request.current) {
      return;
    }

    let authorization: SendConsent | null = null;

    if (accepted.context.requiresSavedConsent === true) {
      const intent = consentForSend(activeConsent, consentRevision.current, confirmed);

      if (intent === 'prompt') {
        openConsentDialog();

        return;
      }

      if (!subject || !policyVersion || !consentKey) {
        transitions.message(chatErrorMessage(new ChatError('CONSENT_CHECK_FAILED')));

        return;
      }

      authorization = { subject, policyVersion, key: consentKey, intent };
    }

    setFeedback(null);
    startChat(accepted, authorization);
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
    checkHistory: () => refresh('check-history'),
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
