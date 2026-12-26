import type { IncomingMessage } from 'node:http';
import { ConflictException } from '@nestjs/common';
import type { AuthStore } from '../auth/auth.store.js';
import type { BrowserRequest, BrowserScanLocalOrigin } from './browser-identity.js';
import { openBrowserReportSession } from './browser-report-session.js';
import { chatTerms } from './chat-terms.js';
import { GITHUB_FULL_SUMMARY_SELECTOR } from './github-summary-context.js';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  bytes,
  historyUnavailable,
  reportBinding,
  type HistoryHead,
  type ReportBinding,
} from './history-contract.js';
import type { ChatDelivery } from './history-delivery.js';
import { historyBodyParsed } from './history-ingress.js';
import { ChatConsentRequired } from './history-request.js';
import type { HistoryRuntime } from './history-runtime.js';
import { requireActiveCaller } from './llm-cancellation.js';
import { resolveProviderRuntime, type LegacyProviderRuntime } from './provider-runtime.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { ReportContext, ReportReader } from './report-context.js';

type HistoryAuthority = {
  auth: AuthStore;
  reports: ReportReader;
  providerRuntime: LegacyProviderRuntime;
  runtime: HistoryRuntime;
  localOrigin: BrowserScanLocalOrigin;
  namespace?: string;
};

export type HistoryResult = {
  value: unknown;
  write(action: () => void): void;
  delivery?: ChatDelivery;
  outputTokens?: number;
  release?(): void;
};
export type PublicChatConsent = { policyVersion: string; grantRevision: string };
type ChatPublication =
  | { kind: 'context'; policy: ProviderRuntimeSnapshot | null; publicPolicyVersion?: string; signal?: never }
  | { kind: 'replay'; policy: ProviderRuntimeSnapshot; publicPolicyVersion?: string; signal: AbortSignal }
  | { kind: 'delivery'; policy: ProviderRuntimeSnapshot; consent?: PublicChatConsent; signal: AbortSignal };
export type HistoryAccess = ReturnType<typeof openHistoryAccess>;

// Keep the original cookie session for the entire request, including deferred
// writes. The history ingress, unlike a summary request, validates its own body.
export function openHistoryAccess(
  request: BrowserRequest,
  mutation: boolean,
  { auth, reports, providerRuntime, runtime, localOrigin, namespace }: HistoryAuthority,
) {
  const { identity, session, guard } = openBrowserReportSession(
    auth,
    request,
    localOrigin,
    HISTORY.busyMs,
    mutation ? () => historyBodyParsed(request as IncomingMessage & BrowserRequest) : null,
  );
  const requiresSavedConsent = localOrigin === 'http://127.0.0.1:8081';

  function readReport(scanId: string): ReportContext {
    return namespace === SOURCE_HISTORY_NAMESPACE
      ? reports.readGitHubSummary(identity, scanId, GITHUB_FULL_SUMMARY_SELECTOR)
      : reports.read(identity, scanId, HISTORY.busyMs);
  }

  function requireCurrent(
    report: ReportBinding,
    policy?: ProviderRuntimeSnapshot | null,
    signal?: AbortSignal,
    publicPolicyVersion?: string,
  ) {
    if (signal) {
      requireActiveCaller(signal);
    }

    const freshPolicy = policy === undefined ? undefined : resolveProviderRuntime(providerRuntime);

    if (
      policy !== undefined &&
      ((freshPolicy?.version ?? null) !== (policy?.version ?? null) ||
        freshPolicy?.provider !== policy?.provider ||
        freshPolicy?.chatVersion !== policy?.chatVersion ||
        freshPolicy?.chatEnabled !== policy?.chatEnabled)
    ) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    const fresh = readReport(report.scanId);

    if (
      !Object.entries(reportBinding(fresh)).every(
        ([key, value]) => (report as Record<string, unknown>)[key] === value,
      )
    ) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }

    if (
      publicPolicyVersion !== undefined &&
      (!freshPolicy?.chatEnabled ||
        chatTerms(freshPolicy, fresh, requiresSavedConsent, namespace).policyVersion !== publicPolicyVersion)
    ) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }
  }

  const requireCurrentChat = (
    report: ReportBinding,
    policy: ProviderRuntimeSnapshot,
    signal: AbortSignal,
    consent?: PublicChatConsent,
  ) => {
    requireCurrent(report, policy, signal, consent?.policyVersion);

    if (consent) {
      const saved = auth.getChatConsent(session);

      if (
        saved.subject !== identity.subject ||
        saved.policyVersion !== consent.policyVersion ||
        saved.revision !== consent.grantRevision
      ) {
        throw new ChatConsentRequired();
      }
    }
  };

  function result(
    report: ReportContext,
    head: HistoryHead,
    value: unknown,
    chat?: ChatPublication,
  ): HistoryResult {
    if (bytes(value) > HISTORY.scopeBytes) {
      return historyUnavailable();
    }

    return {
      value,
      write: (action) =>
        guard(() => {
          if (chat?.kind === 'delivery') {
            requireCurrentChat(report, chat.policy, chat.signal, chat.consent);
          } else {
            requireCurrent(report, chat?.policy, chat?.signal, chat?.publicPolicyVersion);
          }

          // GET and public replay only publish existing data, without expiry recovery.
          const passive = !mutation || (chat?.kind === 'replay' && requiresSavedConsent);
          const store = passive ? runtime.readStore() : runtime.store();
          store.guardHead(identity.subject, report.scanId, head.epoch, head.revision, action, namespace);
        }),
    };
  }

  return { identity, session, requiresSavedConsent, guard, readReport, requireCurrentChat, result };
}
