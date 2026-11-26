import { useEffect, useMemo, useRef, useState } from 'react';
import { ChatConsentError, readChatConsent, saveChatConsent, subscribeChatConsent, type ChatConsent } from '@/shared/api/auth/chatConsent';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { readReportPreferences, subscribeReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import { allowsLegacyChat, ChatError, createChatClient, type ChatClient } from '@/shared/api/scans/llmChatClient';
import { chatContextFence, chatGrantRevisionSchema, chatReceiptMatchesProvider, sameChatBinding, validChatText, verifiedChatSources,
  type ChatContext, type ChatReadiness, type ChatResult } from '@/shared/api/scans/llmChatContract';
import { collectSummarySources, type SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { scanChatInputFeedback } from '../scanChatInputFeedback';
import { chatErrorMessage, chatPresentation, readinessMessages, type ChatOperation, type ChatRequestPhase, type ChatSnapshot as Snapshot } from './chatPresentation';

type ScanChatOptions = {
  status: ScanStatus;
  transport: ScanTransport;
  client?: ChatClient;
};

type Operation = ChatOperation | 'consent';
type ConsentResult =
  | { status: 'read-error' }
  | { status: 'offered' | 'save-error'; grantRevision: string | null }
  | { status: 'saved'; grantRevision: string };
type ConsentCheck = ConsentResult & { key: string; checkRevision: number };

function checkConsent(value: ChatConsent, subject: string, policyVersion: string): ConsentResult {
  const revision = chatGrantRevisionSchema.nullable().safeParse(value.revision);
  if (value.subject !== subject || !revision.success) return { status: 'read-error' };
  if (value.policyVersion !== policyVersion) return { status: 'offered', grantRevision: revision.data };
  return revision.data === null ? { status: 'read-error' } : { status: 'saved', grantRevision: revision.data };
}

function needsContextReadiness(publicReport: boolean, context: ChatContext) {
  return publicReport || context.requiresSavedConsent === true || isPaidDisclosure(context.disclosure);
}

function readinessMatchesContext(ready: ChatReadiness, context: ChatContext) {
  if (!sameChatBinding(ready, context)) return false;
  if (ready.setupAction === 'operator-server-environment-configuration') {
    if (!context.enabled) return true; // Disabled contexts deliberately disclose no provider policy.
    return isPaidDisclosure(context.disclosure) &&
      ready.provider.name === context.disclosure.provider && ready.provider.model === context.disclosure.model;
  }
  if (!context.enabled) return ready.provider.status === 'unverified-profile';
  return (
    context.disclosure?.provider === 'OpenRouter' &&
    'model' in ready.provider &&
    ready.provider.model === context.disclosure.model &&
    ready.provider.endpoint === context.disclosure.providers[0]
  );
}
const policyFence = (v: ChatContext) =>
  JSON.stringify({
    scanId: v.scanId,
    digest: v.digest,
    platform: v.platform,
    reportVersion: v.reportVersion,
    policyVersion: v.policyVersion,
    requiresSavedConsent: v.requiresSavedConsent,
    disclosure: v.disclosure,
    enabled: v.enabled,
    findingCount: v.findingCount,
    findingCounts: v.findingCounts,
    identifierCounts: v.identifierCounts,
    coverage: v.coverage,
  });

// The caller must remain inside the session/report-keyed ChatScope.
export function useScanChat({ status, transport, client: providedClient }: ScanChatOptions) {
  const client = useMemo(() => providedClient ?? createChatClient(scanSession()), [providedClient]);
  const [preferences, setPreferences] = useState(readReportPreferences);
  const current = () => client.current() && reportPreferencesCurrent(preferences);

  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [readiness, setReadiness] = useState<ChatReadiness | null>(null);
  const publicReport = status.profile === PUBLIC_IMAGE_PROFILE;
  const [question, setQuestion] = useState('');
  const [outgoing, setOutgoing] = useState<{ mutationId: string; question: string; phase: ChatRequestPhase } | null>(null);
  const [decision, setDecision] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pending, setPending] = useState(true);
  const [message, setMessage] = useState('');
  const [receipt, setReceipt] = useState<Extract<ChatResult, { reply: unknown }>['usage'] | null>(null);
  const request = useRef<{ controller: AbortController; kind: Operation } | null>(null);
  const generation = useRef(0);
  const questionInput = useRef<HTMLElement | null>(null);
  const chatContent = useRef<HTMLDivElement | null>(null);
  const followLatest = useRef(true);
  const verifiedSources = useRef<{ fence: string; sources: SummarySource[] } | null>(null);
  const [operation, setOperation] = useState<Operation>('read');
  const [consent, setConsent] = useState<ConsentCheck | null>(null);
  const consentRevision = useRef(0);
  const [consentCheckRevision, setConsentCheckRevision] = useState(0);
  const subject = scanSession().subject;
  const context = snapshot?.context;
  const policyVersion = context?.requiresSavedConsent === true ? context.policyVersion : null;
  const consentKey = subject && policyVersion ? JSON.stringify([subject, policyVersion]) : null;
  const activeConsent = consent?.key === consentKey && consent.checkRevision === consentCheckRevision
    ? consent : null;
  const consentStatus = activeConsent?.status ?? 'checking';
  const legacyBlocked = !!context && context.requiresSavedConsent !== true && !allowsLegacyChat();
  // A save's own invalidation is expected. Verify it only after the write has settled.
  const readConsentKey = (pending && (operation === 'read' || operation === 'consent')) ||
    consentStatus === 'save-error' ? null : consentKey;

  useEffect(() => {
    if (!readConsentKey || !subject || !policyVersion) return;
    const controller = new AbortController();
    const revision = consentCheckRevision;
    const publish = (result: ConsentResult) => {
      if (controller.signal.aborted || revision !== consentRevision.current ||
          scanSession().subject !== subject || !client.current() || !reportPreferencesCurrent(preferences)) return;
      setConsent({ key: readConsentKey, checkRevision: revision, ...result });
    };
    void readChatConsent(subject, controller.signal).then(
      (saved) => publish(checkConsent(saved, subject, policyVersion)),
      () => publish({ status: 'read-error' }),
    );
    return () => controller.abort();
  }, [client, consentCheckRevision, policyVersion, preferences, readConsentKey, subject]);

  useEffect(() => {
    const content = chatContent.current;
    if (content && followLatest.current) content.scrollTop = content.scrollHeight;
  }, [snapshot?.history.revision, pending, outgoing?.phase]);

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
    )
      throw new ChatError('STALE');
    if (
      publicReport &&
      (context.findingCount === undefined ||
        context.identifierCounts?.cve !== status.identifierCounts?.cve ||
        context.identifierCounts?.debianTemp !== status.identifierCounts?.debianTemp ||
        (context.identifierCounts?.debianDla ?? 0) !== (status.identifierCounts?.debianDla ?? 0))
    )
      throw new ChatError('STALE');
  }
  async function readReadiness(signal: AbortSignal) {
    try {
      const value = await client.readiness(status.scanId, signal);
      if (
        value.scanId !== status.scanId ||
        value.digest !== status.digest ||
        value.platform !== status.platform
      )
        throw new ChatError('STALE');
      return value;
    } catch (error) {
      if (
        error instanceof ChatError &&
        ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'STALE', 'ABORTED'].includes(error.code)
      )
        throw error;
      if (signal.aborted) throw error;
      // A malformed/offline/timed-out readiness is unknown, never a generation permission; history may still work.
      return null;
    }
  }
  async function readSnapshot(
    signal: AbortSignal,
    observeContext?: (context: ChatContext) => void,
  ): Promise<Snapshot> {
    const context = await client.context(status.scanId, signal);
    checkStatus(context);
    observeContext?.(context);
    const [history, usage, sources] = await Promise.all([
      client.history(context, signal),
      client.usage(context, signal).catch((error) => {
        if (
          error instanceof ChatError &&
          ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'ABORTED', 'TIMEOUT'].includes(error.code)
        )
          throw error;
        return null;
      }),
      verifiedSources.current?.fence === policyFence(context)
        ? Promise.resolve(verifiedSources.current.sources)
        : collectSummarySources(transport, status, signal),
    ]);
    if (publicReport && sources.length !== context.findingCount) throw new ChatError('STALE');
    if (
      history.epoch !== context.epoch ||
      history.revision !== context.revision ||
      !!history.pending !== context.pending
    )
      throw new ChatError('STALE');
    for (const turn of history.turns) {
      if (
        turn.state === 'completed' &&
        sameChatBinding(turn.report, context) &&
        !verifiedChatSources(turn.reply, sources)
      )
        throw new ChatError('INVALID');
    }
    for (const entry of history.decisions) {
      if (
        sameChatBinding(entry.report, context) &&
        entry.sources.some(
          (source) =>
            !sources.some(
              (s) => s.findingId === source.finding.findingId && s.check === source.finding.check,
            ),
        )
      )
        throw new ChatError('INVALID');
    }
    const after = await client.context(status.scanId, signal);
    observeContext?.(after);
    if (chatContextFence(after) !== chatContextFence(context)) throw new ChatError('STALE');
    // The immutable report binding covers these fully verified scanner pages.
    // Cache only for the current session, report and preferences, after the final fence.
    if (!signal.aborted && current()) verifiedSources.current = { fence: policyFence(context), sources };
    return { context, history, usage, sources };
  }
  async function operate(
    kind: Operation,
    timeoutMs: number,
    action: (signal: AbortSignal, publish: (action: () => void) => void) => Promise<void>,
  ) {
    if (request.current || !current()) return;
    const controller = new AbortController();
    request.current = { controller, kind };
    const version = ++generation.current;
    setOperation(kind);
    setPending(true);
    setOutgoing(null);
    setReceipt(null);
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
      if (live()) value();
    };
    try {
      await Promise.race([action(controller.signal, publish), stopped]);
    } catch (error) {
      if (generation.current === version && current()) {
        if (kind === 'consent' && !(error instanceof ChatError &&
          ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'STALE'].includes(error.code))) {
          if (error instanceof ChatConsentError && error.status === 409) {
            recheckConsent();
            setMessage('Согласие изменилось. Проверьте его заново; вопрос не отправлен.');
          } else if (consentKey && activeConsent && 'grantRevision' in activeConsent) {
            setConsent({ key: consentKey, checkRevision: activeConsent.checkRevision,
              status: 'save-error', grantRevision: activeConsent.grantRevision });
          }
          return;
        }
        setSnapshot(null);
        // A known history outage may retain setup blockers, never a generation permission.
        setReadiness((value) =>
          kind === 'read' && error instanceof ChatError && error.code === 'LLM_HISTORY_UNAVAILABLE' && !value?.localReady
            ? value
            : null,
        );
        setSelectedIds([]);
        if (
          error instanceof ChatError &&
          ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'LLM_REPORT_UNAVAILABLE'].includes(error.code)
        ) {
          setQuestion('');
          setDecision('');
        }
        setMessage(error instanceof ChatError && error.code === 'CHAT_AUTHORIZATION_CHANGED'
          ? 'Отправка не разрешена. Повторите загрузку, чтобы проверить доступ и согласие.'
          : chatErrorMessage(error, kind === 'consent' ? 'read' : kind));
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

  function retainedDecisionSources(previous: Snapshot | null, next: Snapshot, ids: string[]) {
    if (
      !previous ||
      policyFence(previous.context) !== policyFence(next.context) ||
      previous.context.epoch !== next.context.epoch ||
      next.context.revision < previous.context.revision
    ) return [];
    return ids.filter(id => {
      const before = previous.sources.find(source => source.findingId === id);
      const after = next.sources.find(source => source.findingId === id);
      return before && after && JSON.stringify(before) === JSON.stringify(after);
    });
  }

  function refresh() {
    if (request.current || !current()) return;
    // Explicit refresh rechecks scanner pages too, including same-ID content drift.
    verifiedSources.current = null;
    setReadiness(null);
    setMessage('');
    recheckConsent();
    // Keep only this mounted session/report's last confirmed view while reading.
    // Any contradictory context or failed read clears it; it never authorizes a mutation.
    const previous = snapshot;
    void operate('read', 45_000, async (signal, publish) => {
      const discardPrevious = () => publish(() => {
        setSnapshot(null);
        setSelectedIds([]);
      });
      const observeContext = (value: ChatContext) => {
        if (
          previous &&
          (policyFence(value) !== policyFence(previous.context) ||
            value.epoch !== previous.context.epoch ||
            value.revision < previous.context.revision)
        )
          discardPrevious();
      };
      // Keep setup diagnostics available even if the history-backed context cannot be read.
      let ready = publicReport ? await readReadiness(signal) : null;
      publish(() => setReadiness(ready));
      if (publicReport && !ready) publish(() => setSnapshot(null));
      else if (publicReport && ready && previous && !readinessMatchesContext(ready, previous.context))
        discardPrevious();
      const next = await readSnapshot(signal, observeContext);
      if (!publicReport && needsContextReadiness(publicReport, next.context)) {
        ready = await readReadiness(signal);
        publish(() => setReadiness(ready));
      }
      if (ready && !readinessMatchesContext(ready, next.context)) {
        publish(() => setReadiness(null));
        if (next.context.requiresSavedConsent === true || allowsLegacyChat()) throw new ChatError('STALE');
      }
      publish(() => {
        setSnapshot(next);
        setSelectedIds(ids => retainedDecisionSources(previous, next, ids));
      });
    });
  }
  useEffect(() => {
    let observedPreferences = preferences;
    const preferencesChanged = () => {
      const fresh = readReportPreferences();
      if (fresh === observedPreferences) return;
      observedPreferences = fresh;
      // A submitted question may already be on the server. Keep only the local, unsent draft.
      const submitted = request.current?.kind === 'chat';
      invalidate();
      setSnapshot(null);
      setReadiness(null);
      setReceipt(null);
      setSelectedIds([]);
      if (submitted) setQuestion('');
      setDecision('');
      setPending(false);
      setMessage(chatErrorMessage(new ChatError(submitted ? 'ABORTED' : 'STALE')));
      setPreferences(fresh);
    };
    const unsubscribePreferences = subscribeReportPreferences(preferencesChanged);
    const unsubscribe = subscribeScanSession(() => {
      invalidate();
      setSnapshot(null);
      setReadiness(null);
      setReceipt(null);
      setSelectedIds([]);
      setQuestion('');
      setDecision('');
      setPending(false);
    });
    const unsubscribeConsent = subscribeChatConsent((changedSubject) => {
      if (subject && changedSubject === subject) recheckConsent();
    });
    preferencesChanged();
    refresh();
    return () => {
      invalidate();
      unsubscribe();
      unsubscribePreferences();
      unsubscribeConsent();
    };
    // Initial connection is GET-only. A preference change invalidates it without starting another read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  function acceptConsent() {
    if (!snapshot || !subject || !policyVersion || !consentKey || !current() ||
        request.current || pending || !activeConsent ||
        (activeConsent.status !== 'offered' && activeConsent.status !== 'save-error') ||
        activeConsent.checkRevision !== consentRevision.current) return;
    const expectedGrantRevision = activeConsent.grantRevision;
    const revision = consentRevision.current;
    setMessage('');
    void operate('consent', 45_000, async (signal, publish) => {
      const before = await client.context(status.scanId, signal);
      checkStatus(before);
      if (policyFence(before) !== policyFence(snapshot.context) || signal.aborted || !current() ||
          scanSession().subject !== subject) throw new ChatError('STALE');
      if (revision !== consentRevision.current) return;
      const saved = await saveChatConsent(subject, policyVersion, expectedGrantRevision, signal);
      if (checkConsent(saved, subject, policyVersion).status !== 'saved') throw new ChatError('INVALID');
      publish(() => setConsent(null));
    });
  }

  function mutate(kind: 'chat' | 'decision') {
    const accepted = snapshot;
    const needsSavedConsent = kind === 'chat' && accepted?.context.requiresSavedConsent === true;
    // The click/Enter is bound to the grant already verified for this view, not a later grant.
    const grantRevision = activeConsent?.status === 'saved' ? activeConsent.grantRevision : undefined;
    if (
      !accepted ||
      pending ||
      accepted.context.pending ||
      !current() ||
      (kind === 'chat' &&
        (!accepted.context.enabled || legacyBlocked ||
          (needsContextReadiness(publicReport, accepted.context) && !readiness?.localReady) ||
          (needsSavedConsent && (!consentKey || !grantRevision ||
            activeConsent?.checkRevision !== consentRevision.current))))
    )
      return;
    const value = kind === 'chat' ? question : decision;
    if (!validChatText(value)) {
      setMessage(scanChatInputFeedback(value) ?? chatErrorMessage(new ChatError('INPUT')));
      return;
    }
    if (request.current) return;
    setMessage('');
    followLatest.current = true;
    const mutationId = crypto.randomUUID();
    const ids = [...selectedIds];
    const revision = consentRevision.current;
    void operate(kind, kind === 'chat' ? 120_000 : 45_000, async (signal, publish) => {
      const showPhase = (phase: ChatRequestPhase) => {
        if (kind === 'chat') publish(() => setOutgoing({ mutationId, question: value, phase }));
      };
      // Display the explicit local attempt before preflight, without changing verified history or the retry draft.
      showPhase('checking');
      if (kind === 'chat' && needsContextReadiness(publicReport, accepted.context)) {
        const ready = await readReadiness(signal);
        publish(() => setReadiness(ready));
        if (!ready?.localReady) throw new ChatError('LLM_CONFIGURATION_UNAVAILABLE');
        if (!readinessMatchesContext(ready, accepted.context)) throw new ChatError('STALE');
      }
      if (needsSavedConsent && subject && policyVersion && consentKey) {
        let result: ConsentResult;
        try {
          result = checkConsent(await readChatConsent(subject, signal), subject, policyVersion);
        } catch {
          result = { status: 'read-error' };
        }
        if (result.status !== 'saved' || result.grantRevision !== grantRevision) {
          publish(() => {
            if (revision !== consentRevision.current) return;
            setConsent({ key: consentKey, checkRevision: revision, ...result });
            if (result.status === 'saved') setMessage('Согласие изменилось. Отправьте сохранённый черновик заново.');
          });
          return;
        }
      }
      const before = await client.context(status.scanId, signal);
      checkStatus(before);
      if (chatContextFence(before) !== chatContextFence(accepted.context) || signal.aborted || !current())
        throw new ChatError('STALE');
      if (needsSavedConsent && (!subject || !policyVersion || !consentKey ||
        scanSession().subject !== subject || revision !== consentRevision.current)) return;
      const send = async () => {
        try {
          return kind === 'chat'
            ? needsSavedConsent
              ? await client.chat(before, value, mutationId, signal, grantRevision)
              : await client.chat(before, value, mutationId, signal)
            : await client.decision(before, value, ids, mutationId, signal);
        } catch (error) {
          // Recovery reads never repeat a paid POST or turn a typed provider
          // failure into success. Only this exact completed/failed turn may appear.
          if (kind !== 'chat' || signal.aborted || !current() || !(error instanceof ChatError)) throw error;
          // The POST can still be denied after the last GET (e.g. consent revoked in another tab).
          if (needsSavedConsent && ['LLM_CONSENT_REQUIRED', 'ACCESS'].includes(error.code))
            throw new ChatError('CHAT_AUTHORIZATION_CHANGED');
          const deliveryFailure = ['DELIVERY', 'TIMEOUT'].includes(error.code);
          const terminalFailure = ['LLM_UNAVAILABLE', 'LLM_PROVIDER_UNAVAILABLE', 'LLM_INVALID_RESPONSE',
            'LLM_PROVIDER_TIMEOUT', 'LLM_PROVIDER_RATE_LIMITED', 'LLM_PROVIDER_AUTH_FAILED'].includes(error.code);
          const contextRejected = error.code === 'LLM_CONTEXT_LIMIT';
          if (!deliveryFailure && !terminalFailure && !contextRejected) throw error;
          showPhase('verifying');
          const recovered = await readSnapshot(signal).catch(() => { throw error; });
          if (contextRejected) {
            if (policyFence(recovered.context) !== policyFence(before) || recovered.context.epoch !== before.epoch ||
              recovered.context.pending || recovered.history.revision !== before.revision) throw error;
            publish(() => {
              setSnapshot(recovered);
              setSelectedIds(previous => retainedDecisionSources(accepted, recovered, previous));
              setMessage(chatErrorMessage(error, kind));
            });
            return null;
          }
          const saved = recovered.history.turns.find(turn => turn.mutationId === mutationId);
          if (policyFence(recovered.context) !== policyFence(before) ||
            recovered.context.epoch !== before.epoch || recovered.context.pending ||
            recovered.history.epoch !== before.epoch || recovered.history.revision !== before.revision + 2 ||
            !saved || saved.question !== value || !sameChatBinding(saved.report, before)) throw error;
          if (terminalFailure) {
            if (saved.state !== 'failed') throw error;
            publish(() => {
              setSnapshot(recovered);
              setSelectedIds(previous => retainedDecisionSources(accepted, recovered, previous));
              setMessage(chatErrorMessage(error, kind));
            });
            return null;
          }
          if (saved.state !== 'completed' || !verifiedChatSources(saved.reply, recovered.sources)) throw error;
          publish(() => {
            setSnapshot(recovered);
            setQuestion('');
            setSelectedIds(previous => retainedDecisionSources(accepted, recovered, previous));
            setMessage('Ответ сохранён. Соединение прервалось, поэтому ответ прочитан из подтверждённой истории без повторной отправки.');
          });
          return null;
        }
      };
      showPhase('answering');
      const result = await send();
      if (!result) return;
      if (signal.aborted || !current()) throw new ChatError('STALE');
      if (
        'reply' in result &&
        (!verifiedChatSources(result.reply, accepted.sources) ||
          !chatReceiptMatchesProvider(result.usage, before))
      )
        throw new ChatError('INVALID');
      // No optimistic assistant or decision. Status-only duplicate, ambiguous cancellation and disconnect recover through GET.
      showPhase('verifying');
      const next = await readSnapshot(signal);
      if (
        policyFence(next.context) !== policyFence(accepted.context) ||
        next.history.epoch !== accepted.context.epoch ||
        next.history.revision < result.revision
      )
        throw new ChatError('STALE');
      if ('reply' in result) {
        const saved = next.history.turns.find((t) => t.id === result.turnId && t.mutationId === mutationId);
        if (
          !saved ||
          saved.state !== 'completed' ||
          saved.question !== value ||
          !sameChatBinding(saved.report, accepted.context) ||
          next.history.revision !== result.revision ||
          JSON.stringify(saved.reply) !== JSON.stringify(result.reply)
        )
          throw new ChatError('INVALID');
      } else if (
        kind === 'decision' &&
        !('duplicate' in result) &&
        !next.history.decisions.some((d) => d.mutationId === mutationId && d.text === value)
      )
        throw new ChatError('INVALID');
      publish(() => {
        setSnapshot(next);
        setSelectedIds(ids => kind === 'decision' ? [] : retainedDecisionSources(accepted, next, ids));
        if (kind === 'chat') setQuestion('');
        else setDecision('');
        if ('reply' in result) setReceipt(result.usage);
        if ('duplicate' in result) setMessage('Запрос уже зарегистрирован. История обновлена.');
      });
    });
  }
  const presentation = chatPresentation({ snapshot, question, decision, pending,
    operation: operation === 'consent' ? 'read' : operation, publicReport, readiness, message });
  const available = !!snapshot && !pending && !context?.pending && current();
  const requiresSavedConsent = context?.requiresSavedConsent === true;
  const needsReadiness = presentation.needsReadiness || requiresSavedConsent;
  const generationAllowed = !legacyBlocked && presentation.generationAllowed &&
    (!requiresSavedConsent || (readiness?.localReady === true && consentStatus === 'saved'));
  const connection = pending && operation === 'consent' ? 'Сохраняем согласие…'
    : presentation.connection || (!pending && !context?.pending && needsReadiness && !readiness?.localReady && context?.enabled
      ? (readiness?.blockers.length ? readinessMessages[readiness.blockers[0]]
        : 'Не удалось проверить готовность чата. Обновите историю позже.') : '');
  const outgoingQuestion = pending && operation === 'chat' && outgoing && snapshot && current() &&
    !snapshot.history.turns.some(turn => turn.mutationId === outgoing.mutationId) ? outgoing : null;
  return { ...presentation, needsReadiness, generationAllowed, connection, status, snapshot, readiness,
    question, outgoingQuestion, decision, selectedIds, pending, message, receipt, operation, available, current, refresh, mutate,
    setQuestion, setDecision, setSelectedIds, questionInput, chatContent, followLatest, consentKey, legacyBlocked,
    consentStatus: pending && operation === 'consent' ? 'saving' as const : consentStatus,
    acceptConsent, recheckConsent };
}
