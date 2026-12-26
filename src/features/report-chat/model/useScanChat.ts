import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { subscribeChatConsent } from '@/shared/api/auth/chatConsent';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  subscribeReportPreferences,
  useReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
import { reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import { startReportDeadline } from '@/shared/api/scans/reportDeadline';
import { ChatError, createChatClient, type ChatClient } from '@/shared/api/scans/llmChatClient';
import { validChatQuestion, validChatText, type ChatReadiness } from '@/shared/api/scans/llmChatContract';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { useChatDraftPersistence, useScanChatDraft } from './useScanChatDraft';
import { createChatHistoryReader, type VerifiedChatSources } from './chatHistoryReader';
import {
  chatErrorMessage,
  chatPresentation,
  readinessMessages,
  type ChatOperation,
  type ChatRequestPhase,
} from './chatPresentation';
import type { ChatSnapshot } from './chatSnapshot';
import { chatSubmissionBlocker } from './chatSubmission';
import { createChatTransitions, type ChatFeedback, type HistoryRefresh } from './chatTransitions';
import { scanChatInputFeedback } from './scanChatInputFeedback';
import type { SubmittedChat } from './scanChatRecovery';
import { prepareQuestionSend } from './scanChatSend';
import { prepareDecisionSave, synchronizeChat, type ChatAction } from './scanChatSync';
import { useScanChatConsent } from './useScanChatConsent';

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
  const draft = useScanChatDraft(status, draftScope);
  const { question, visibleText } = draft;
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
  useChatDraftPersistence(client, draft, operation, pending);
  const generation = useRef(0);
  const questionInput = useRef<HTMLElement | null>(null);
  const chatContent = useRef<HTMLDivElement | null>(null);
  const followLatest = useRef(true);
  const verifiedSources = useRef<VerifiedChatSources | null>(null);

  const transitions = createChatTransitions({
    setSnapshot,
    setReadiness,
    setSelectedIds,
    setQuestion: draft.setQuestion,
    setDecision,
    setFeedback,
  });

  const context = snapshot?.context;
  const consent = useScanChatConsent({
    client,
    preferences,
    context,
    reading: pending && operation === 'read',
    message: transitions.message,
    setConsentDialogOpen,
  });
  const { subject, consentKey, consentStatus, legacyBlocked } = consent;
  const session = { client, status, current };
  const history = createChatHistoryReader({ ...session, transport, loadSources, verifiedSources });
  const { publicReport } = history;
  const sync = { history, transitions, setReadiness, submittedChat };

  // The preloaded dialog has no scroll range while hidden. Follow the newest
  // turn on reveal unless the reader has scrolled back to an earlier answer.
  useLayoutEffect(() => {
    const content = chatContent.current;

    if (visible && content && followLatest.current) {
      content.scrollTop = content.scrollHeight;
    }
  }, [visible, snapshot?.history.revision, pending, outgoing?.phase]);

  function invalidate() {
    consent.invalidate();
    generation.current++;
    verifiedSources.current = null;
    request.current?.controller.abort();
    request.current = null;
  }

  async function operate(kind: ChatOperation, timeoutMs: number, action: ChatAction) {
    if (request.current || !current()) {
      return;
    }

    const controller = new AbortController();
    request.current = { controller, kind };
    const version = ++generation.current;
    setOperation(kind);
    setPending(true);
    setOutgoing(null);
    const deadline = startReportDeadline(controller, timeoutMs, (code) => new ChatError(code));
    const live = () => generation.current === version && !controller.signal.aborted && current();
    // The guarded publish callback also fences injected clients that ignore AbortSignal.
    const publish = (value: () => void) => {
      if (live()) {
        value();
      }
    };
    try {
      await deadline.wait(action(controller.signal, publish));
    } catch (error) {
      if (generation.current === version && current()) {
        transitions.failed(kind, error, request.current?.sentMutationId);
      }
    } finally {
      deadline.clear();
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

    consent.recheck();
    void operate('read', 45_000, synchronizeChat(sync, snapshot, mode));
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
        consent.recheck();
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

  function recordSubmission(signal: AbortSignal, attempt: SubmittedChat) {
    if (request.current?.controller.signal === signal) {
      request.current.sentMutationId = attempt.mutationId;
      submittedChat.current = attempt;
    }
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
      void operate('decision', 45_000, prepareDecisionSave(session, sync, accepted, value, selectedIds));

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

    const authorization = accepted.context.requiresSavedConsent === true ? consent.prepare(confirmed) : null;

    if (authorization === 'prompt') {
      openConsentDialog();

      return;
    }

    if (authorization === 'blocked') {
      return;
    }

    setFeedback(null);
    const send = prepareQuestionSend(session, sync, accepted, {
      question,
      authorization,
      consent,
      onPhase: (mutationId, phase) => setOutgoing({ mutationId, question, phase }),
      onSubmitted: recordSubmission,
    });
    followLatest.current = true;
    void operate('chat', 120_000, send);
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
    setQuestion: draft.editQuestion,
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
