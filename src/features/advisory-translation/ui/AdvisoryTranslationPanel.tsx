import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import {
  REPORT_AUTOMATION_REVISION,
  subscribeReportPreferences,
  useReportPreferences,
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
type Props = {
  findingId: string;
  vulnerabilityId: string;
  assessmentIndex: number;
  assessment: AdvisoryAssessment;
  client?: AdvisoryTranslationClient;
};
type Snapshot = {
  context: TranslationContext;
  readiness: TranslationReadiness;
};
type Operation = 'read' | TranslationIntent;
const sessionKey = () => JSON.stringify(scanSession());

export function AdvisoryTranslationPanel(props: Props) {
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
function TranslationScope({
  status,
  findingId,
  vulnerabilityId,
  assessmentIndex,
  assessment,
  client: providedClient,
  preferences,
}: Props & { status: ScanStatus | null; preferences: ReturnType<typeof useReportPreferences> }) {
  const panelId = useId();
  const client = useMemo(() => providedClient ?? createAdvisoryTranslationClient(), [providedClient]);
  const current = () => client.current() && reportPreferencesCurrent(preferences, 'translation');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  const [operation, setOperation] = useState<Operation | null>(null);
  const [notice, setNotice] = useState<{ action: Operation; message: string } | null>(null);
  const pending = operation !== null;
  const message = notice?.message;
  const [result, setResult] = useState<TranslationReply | null>(null);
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
    setResult(null);
    setOperation(null);
  }
  function readMetadata(signal: AbortSignal, refreshVersion?: number) {
    // An explicit refresh must not rejoin a cancelled read whose queue cleanup is still pending.
    const refresh = refreshVersion === undefined ? null : [panelId, refreshVersion];
    const key = JSON.stringify(['translation-metadata', status, selection, vulnerabilityId, assessment, refresh]);
    return runReportMetadata(key, signal, readSnapshot);
  }
  async function readSnapshot(signal: AbortSignal): Promise<Snapshot> {
    if (!status || !allowed || signal.aborted || !current()) throw new TranslationError('STALE');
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
    )
      throw new TranslationError('STALE');
    if (
      context.enabled &&
      (readiness.provider.status === 'unverified-profile' ||
        readiness.provider.model !== context.disclosure?.model ||
        readiness.provider.endpoint !== context.disclosure?.providers[0])
    )
      throw new TranslationError('STALE');
    if (context.enabled && !allowAutomationDisclosure(context.disclosure, 'translation'))
      throw new ReportAutomationError('DISCLOSURE');
    return { context, readiness };
  }
  async function operate(action: Operation, accepted = snapshot, automate = false) {
    if (
      !available ||
      request.current ||
      !current() ||
      (action !== 'read' &&
        (!accepted?.context.enabled || !accepted.context.policyVersion || !accepted.readiness.localReady))
    )
      return;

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
      setResult(null);
      setNotice(null);
    }
    let latest: Snapshot | null = null;
    let validated: TranslationReply | null = null;
    const run = async () => {
      // Mutation tasks already own a queue slot; passive snapshots must acquire one first.
      const before = await (action === 'read'
        ? readMetadata(controller.signal, automate ? undefined : version)
        : readSnapshot(controller.signal));
      if (!live()) return;
      latest = before;
      setSnapshot(before);
      if (action === 'read') {
        if (accepted && translationContextFence(before.context) !== translationContextFence(accepted.context))
          setResult(null);
        setNotice((previous) => (previous?.action === 'read' ? null : previous));
        return;
      }
      if (!accepted || translationContextFence(before.context) !== translationContextFence(accepted.context))
        throw new TranslationError('STALE');
      if (!before.readiness.localReady || !before.context.enabled || !before.context.policyVersion)
        throw new TranslationError('LLM_CONFIGURATION_UNAVAILABLE');
      if (!live()) throw new TranslationError('STALE');
      const reply = await client.translate(
        before.context,
        { accepted: true, policyVersion: before.context.policyVersion },
        action,
        controller.signal,
      );
      if (!live()) return;
      if (!matchesTranslationFields(reply, assessment)) throw new TranslationError('INVALID');
      const after = await readSnapshot(controller.signal);
      if (!live()) return;
      latest = after;
      setSnapshot(after);
      if (
        !after.readiness.localReady ||
        translationContextFence(after.context) !== translationContextFence(before.context)
      )
        throw new TranslationError('STALE');
      validated = reply;
    };
    try {
      if (action === 'read') {
        await Promise.race([run(), stopped]);
      } else if (accepted) {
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
              if (!live() || !validated) throw new TranslationError('STALE');
              return { reply: validated, fence: translationContextFence(accepted.context) };
            },
            action === 'manual',
          ),
          stopped,
        ]);
        if (!live()) return;
        if (value.fence !== translationContextFence(accepted.context)) throw new TranslationError('STALE');
        const after = await Promise.race([readMetadata(controller.signal), stopped]);
        if (!live()) return;
        if (
          !after.readiness.localReady ||
          translationContextFence(after.context) !== translationContextFence(accepted.context)
        )
          throw new TranslationError('STALE');
        if (!live()) return;
        setSnapshot(after);
        setResult(value.reply);
        setShowTranslation(true);
      }
    } catch (error) {
      if (generation.current === version && current()) {
        setSnapshot(latest ?? (action === 'read' ? null : accepted));
        setResult(null);
        setNotice({ action, message: reportAutomationMessage(error) ?? translationErrorMessage(error) });
      }
    } finally {
      clearTimeout(timer);
      if (generation.current === version) {
        request.current = null;
        setOperation(null);
      }
      controller.abort();
    }
    if (action === 'read' && automate && latest && generation.current === version && authorized && current())
      void operate('automatic', latest);
  }
  useEffect(() => {
    // Only opened cards mount this scope. Saved Russian-language authorization permits one attempt.
    const unsubscribePreferences = subscribeReportPreferences(() => {
      if (!reportPreferencesCurrent(preferences, 'translation')) clear();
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
  const ready =
    available && !!context?.enabled && !!context.policyVersion && snapshot?.readiness.localReady === true;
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
      {available ? (
        <button type="button" className="scan-a1__link" disabled={pending} onClick={() => void operate('read')}>
          Обновить условия перевода
        </button>
      ) : null}
      {ready && !pending && !result ? (
        <button
          type="button"
          className="scan-a1__link"
          onClick={() => void operate('manual')}
        >
          {message ? 'Повторить перевод' : 'Перевести'}
        </button>
      ) : null}
      {authorized && !pending && !message && snapshot && (!snapshot.readiness.localReady || !context?.enabled) ? (
        <p role="status">
          {result
            ? 'Новый перевод недоступен. Доступен ранее полученный перевод.'
            : 'Перевод недоступен. Показан оригинал.'}
        </p>
      ) : null}
      {operation !== null ? (
        <>
          <p role="status">{operation === 'read' ? 'Проверяем условия перевода…' : 'Готовим перевод…'}</p>
          <button
            type="button"
            className="scan-a1__link"
            onClick={() => {
              clear();
              setNotice({
                action: operation,
                message: operation === 'read'
                  ? 'Ожидание перевода остановлено.'
                  : translationErrorMessage(new TranslationError('ABORTED')),
              });
            }}
          >
            Отменить ожидание перевода
          </button>
        </>
      ) : null}
      {!pending && message ? <p role="alert">{message}</p> : null}
      {result ? (
        <div>
          <p>Машинный перевод на русский · не официальный текст NVD или БДУ. Сверяйте с оригиналом.</p>
          <div role="group" aria-label="Отображение перевода">
            <button
              type="button"
              className="scan-a1__link"
              aria-pressed={!showTranslation}
              onClick={() => setShowTranslation(false)}
            >
              Оригинал
            </button>
            <button
              type="button"
              className="scan-a1__link"
              aria-pressed={showTranslation}
              onClick={() => setShowTranslation(true)}
            >
              Перевод
            </button>
          </div>
          {showTranslation ? (
            <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {result.translation.title !== null ? (
                <p>
                  <strong>Перевод заголовка: </strong>
                  {result.translation.title}
                </p>
              ) : null}
              {result.translation.description !== null ? (
                <p>
                  <strong>Перевод описания: </strong>
                  {result.translation.description}
                </p>
              ) : null}
              <p>
                {result.provider} · {result.model} · {result.generatedAt}
              </p>
            </div>
          ) : (
            <p>Показан оригинальный текст источника выше.</p>
          )}
          {assessment.title.state === 'truncated' || assessment.description.state === 'truncated' ? (
            <p>Исходный текст сокращён; перевод не восстанавливает пропущенное.</p>
          ) : null}
          {assessment.title.redacted || assessment.description.redacted ? (
            <p>Скрытые поля не переводились и не восстанавливались.</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
