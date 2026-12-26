import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { tokenFrom } from '../auth/auth.controller.js';
import { REPORT_PREFERENCES_REVISION, type AuthStore } from '../auth/auth.store.js';
import type { Identity } from '../security/identity.js';
import { browserIdentity, type BrowserRequest, type BrowserScanLocalOrigin } from './browser-identity.js';
import type { LlmRuntime } from './llm-runtime.js';
import { resolveProviderRuntime } from './provider-runtime.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { ReportContext, ReportReader } from './report-context.js';
import { SUMMARY_STORAGE } from './summary-record.js';
import {
  browserSummaryPolicy,
  requireBrowserSummary,
  requireCurrentSummary,
  type SummaryIntent,
} from './summary-request.js';

type SummaryAuthority = {
  auth: AuthStore;
  localOrigin: BrowserScanLocalOrigin;
  reports: ReportReader;
  runtime: LlmRuntime;
};
type ReportAction<T> = (report: ReportContext, policy: ProviderRuntimeSnapshot | null) => T;
export type SummaryAdmission = {
  report: ReportContext;
  policy: ProviderRuntimeSnapshot;
  intent: SummaryIntent;
};
export type SummaryGeneration = SummaryAdmission & {
  scanId: string;
  signal: AbortSignal;
  expiresAt: number;
};
export type SummaryAccess = ReturnType<typeof openSummaryAccess>;

function withReadScope(identity: Identity): Identity {
  return { ...identity, scope: [...identity.scope, 'scan:read'] };
}

// Bind one request to its original cookie session. Each guarded operation checks
// the caller again, including operations after a provider await or a delayed write.
export function openSummaryAccess(
  request: BrowserRequest,
  sourceFindingId: string | undefined,
  { auth, localOrigin, reports, runtime }: SummaryAuthority,
) {
  const caller = browserIdentity(auth, request, false, localOrigin);
  const session = auth.sessionForToken(tokenFrom(request) ?? '');

  if (!session || session.subject !== caller.subject) {
    throw new ServiceUnavailableException({ errorCode: 'AUTH_UNAVAILABLE' });
  }

  const identity = withReadScope(caller);
  const withSession = <T>(mutation: boolean, action: (current: Identity) => T): T =>
    auth.guardSession(
      session,
      () => {
        const current = browserIdentity(auth, request, mutation, localOrigin);

        if (current.subject !== identity.subject) {
          throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
        }

        return action(withReadScope(current));
      },
      SUMMARY_STORAGE.busyMs,
    );

  // Only under the auth writer lock. Automatic consent can be revoked while a request is in flight.
  const requirePreference = (intent?: SummaryIntent) => {
    if (intent !== 'automatic') {
      return;
    }

    const preferences = auth.getReportPreferences(session);

    if (preferences.autoSummary !== true || preferences.revision !== REPORT_PREFERENCES_REVISION) {
      throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
    }
  };

  function readReport(current: Identity, scanId: string) {
    return sourceFindingId === undefined
      ? reports.read(current, scanId, SUMMARY_STORAGE.busyMs)
      : reports.readGitHubSummary(current, scanId, sourceFindingId);
  }

  function admit(scanId: string, body: unknown): SummaryAdmission {
    const { report, intent, consent } = withSession(true, (current) => {
      const report = readReport(current, scanId);
      requireBrowserSummary(body, report, sourceFindingId);
      const intent = body.intent;
      requirePreference(intent);

      return { report, intent, consent: body.consent };
    });
    const policy = browserSummaryPolicy(resolveProviderRuntime(runtime), report, consent, sourceFindingId);

    return { report, policy, intent };
  }

  function withReport<T>(scanId: string, action: ReportAction<T>): T {
    // Owner lookup and the current report precede policy disclosure or access to stored output.
    return withSession(false, (current) =>
      reports.withSummaryReport(
        current,
        scanId,
        (report) => action(report, resolveProviderRuntime(runtime)),
        sourceFindingId,
      ),
    );
  }

  function withCurrent<T>(
    generation: SummaryGeneration,
    action: (fresh: ReportContext) => T,
    reportLock: 'acquire' | 'held' = 'acquire',
  ): T {
    const { scanId, report, policy, signal, intent } = generation;
    const checked: ReportAction<T> = (fresh, current) => {
      requireCurrentSummary(report, policy, fresh, current, signal);
      requirePreference(intent);

      return action(fresh);
    };

    if (reportLock === 'held') {
      // The final send runs inside withSummaryReport. A second writer lock would self-block.
      return withSession(false, (current) =>
        checked(readReport(current, scanId), resolveProviderRuntime(runtime)),
      );
    }

    return withReport(scanId, checked);
  }

  return { identity, sourceFindingId, admit, withReport, withCurrent, requirePreference };
}
