import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { isLuna, lunaConsentVersion } from './github-luna.js';
import { configError } from './openrouter-provider.js';
import type { LlmPolicy } from './policy.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { QuotaBindings } from './quota-ledger.js';
import type { ReportContext } from './report-contract.js';
import { exact } from './response.js';
import { selectPreparedSummary } from './summary-context.js';
import { requirePublicSummaryReport } from './summary-report-support.js';

export type SummaryIntent = 'automatic' | 'explicit';
type SummaryRequest = { consent: Record<string, unknown> };

function requireConsent(
  body: Record<string, unknown>,
  report: ReportContext,
): asserts body is Record<string, unknown> & SummaryRequest {
  if (!exact(body.consent, ['accepted', 'policyVersion']) || body.consent.accepted !== true) {
    throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
  }

  if (body.reportVersion !== report.reportVersion) {
    throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
  }
}

// An unmarked public POST could be an automatic request from an already-open tab.
export function requireBrowserSummary(
  body: unknown,
  report: ReportContext,
  sourceFindingId?: string,
): asserts body is SummaryRequest & { intent: SummaryIntent } {
  if (
    !exact(body, ['reportVersion', 'consent', 'intent']) ||
    (body.intent !== 'automatic' && body.intent !== 'explicit')
  ) {
    throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
  }

  if (sourceFindingId !== undefined && body.intent !== 'explicit') {
    throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
  }

  requireConsent(body, report);
  requirePublicSummaryReport(report);
}

export function requireStandaloneSummary(
  body: unknown,
  report: ReportContext,
): asserts body is SummaryRequest {
  if (!exact(body, ['reportVersion', 'consent'])) {
    throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
  }

  requireConsent(body, report);
}

export function requireEvidence(report: ReportContext) {
  if (!report.findings.length) {
    throw new ConflictException({ errorCode: 'LLM_NO_EVIDENCE' });
  }
}

export function browserSummaryPolicy(
  policy: ProviderRuntimeSnapshot | null,
  report: ReportContext,
  consent: SummaryRequest['consent'],
  sourceFindingId?: string,
) {
  if (!policy?.durableSummary || (sourceFindingId !== undefined && !isLuna(policy))) {
    throw configError();
  }

  const version =
    sourceFindingId === undefined ? policy.version : lunaConsentVersion(policy.version, sourceFindingId);

  if (consent.policyVersion !== version) {
    throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
  }

  requireEvidence(report);

  return policy;
}

export function standaloneSummaryPolicy(
  policy: LlmPolicy | null,
  report: ReportContext,
  body: SummaryRequest,
) {
  if (!policy) {
    throw configError();
  }

  if (body.consent.policyVersion !== policy.version) {
    throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
  }

  if (
    !report.profile &&
    (report.findings.length > policy.findings ||
      Buffer.byteLength(JSON.stringify(report)) > policy.requestBytes)
  ) {
    throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
  }

  return policy;
}

export function requireCurrentSummary(
  report: ReportContext,
  policy: ProviderRuntimeSnapshot,
  fresh: ReportContext,
  current: ProviderRuntimeSnapshot | null,
  signal?: AbortSignal,
) {
  if (signal?.aborted) {
    throw new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
  }

  if (
    fresh.reportVersion !== report.reportVersion ||
    fresh.digest !== report.digest ||
    fresh.platform !== report.platform
  ) {
    throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
  }

  if (current?.version !== policy.version) {
    throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
  }

  if (!current?.durableSummary || current.provider !== policy.provider) {
    throw configError();
  }
}

// The preview, usage estimate and reservation must make the same bounded selection.
export function prepareSummaryCandidate(
  report: ReportContext,
  policy: ProviderRuntimeSnapshot,
  inputCeiling: number,
) {
  return selectPreparedSummary(report, policy.findings, inputCeiling, policy.prepareSummary);
}

export function requestBinding(
  subject: string,
  scanId: string,
  report: ReportContext,
  policy: ProviderRuntimeSnapshot,
  prepared: { hash: string },
): QuotaBindings {
  return {
    subject,
    scanId,
    reportVersion: report.reportVersion,
    policyVersion: policy.providerPolicyVersion,
    requestHash: prepared.hash,
  };
}
