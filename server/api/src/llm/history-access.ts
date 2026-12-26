import type { IncomingMessage } from 'node:http';
import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { originForRequest, tokenFrom } from '../auth/auth.controller.js';
import type { AuthStore } from '../auth/auth.store.js';
import type { Identity } from '../security/identity.js';
import { browserIdentity, type BrowserRequest, type BrowserScanLocalOrigin } from './browser-identity.js';
import { chatTerms } from './chat-terms.js';
import { GITHUB_FULL_SUMMARY_SELECTOR } from './github-summary-context.js';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  bytes,
  historyUnavailable,
  invalidHistoryRequest,
  reportBinding,
  type HistoryHead,
  type ReportBinding,
} from './history-contract.js';
import type { ChatDelivery } from './history-delivery.js';
import { historyBodyParsed } from './history-ingress.js';
import { ChatConsentRequired } from './history-request.js';
import type { HistoryRuntime } from './history-runtime.js';
import { stoppedDiagnostic } from './provider-diagnostic.js';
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
  const base = browserIdentity(auth, request, false, localOrigin);

  if (mutation) {
    originForRequest(request);

    if (!historyBodyParsed(request as IncomingMessage & BrowserRequest)) {
      return invalidHistoryRequest();
    }
  }

  const session = auth.sessionForToken(tokenFrom(request) ?? '');

  if (!session || session.subject !== base.subject) {
    throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
  }

  const identity: Identity = { subject: base.subject, scope: [...base.scope, 'scan:read'] };
  const requiresSavedConsent = localOrigin === 'http://127.0.0.1:8081';
  const guard = <T>(action: () => T, busyMs = 100): T =>
    auth.guardSession(
      session,
      () => {
        const current = browserIdentity(auth, request, false, localOrigin);

        if (current.subject !== identity.subject) {
          throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
        }

        return action();
      },
      Math.min(busyMs, HISTORY.busyMs),
    );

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
    if (signal?.aborted) {
      const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
      stoppedDiagnostic(signal, error);
      throw error;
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
