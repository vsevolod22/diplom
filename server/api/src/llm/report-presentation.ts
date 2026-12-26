import { ServiceUnavailableException } from '@nestjs/common';
import type { LlmPolicy } from './policy.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { QuotaSnapshot } from './quota-ledger.js';
import type { ReportContext } from './report-contract.js';
import { validateReply } from './response.js';
import type { SummaryResponse } from './summary-result-cache.js';

export function profileCounts(report: ReportContext) {
  return {
    findingCount: report.findingCount,
    findingCounts: report.findingCounts,
    identifierCounts: report.identifierCounts,
    coverage: report.coverage,
  };
}

export function availableUsage(snapshot: QuotaSnapshot, policy: ProviderRuntimeSnapshot | null) {
  return {
    available: true,
    ...snapshot,
    ...(policy && policy.provider !== 'OpenRouter'
      ? { monetaryLimit: snapshot.monetaryLimit ?? 'capped' }
      : {}),
  };
}

// Validate citations against the selected evidence, but display counts for the whole report.
function selectedResponse<T extends SummaryResponse>(
  result: T,
  report: ReportContext,
  selection: ReportContext['contextSelection'],
) {
  return selection
    ? {
        ...result,
        findingCount: report.findingCount,
        identifierCounts: report.identifierCounts,
        findingCounts: report.findingCounts,
        coverage: report.coverage,
        contextSelection: selection,
      }
    : result;
}

function boundedResponse<T extends SummaryResponse>(value: T, policy: { responseBytes: number }): T {
  if (Buffer.byteLength(JSON.stringify(value)) > policy.responseBytes) {
    throw new ServiceUnavailableException({ errorCode: 'LLM_RESPONSE_LIMIT' });
  }

  return value;
}

export function standaloneSummaryResponse(
  reply: unknown,
  report: ReportContext,
  sentReport: ReportContext,
  policy: LlmPolicy,
) {
  const result = validateReply(reply, sentReport, policy.freeOnly);

  return boundedResponse(selectedResponse(result, report, sentReport.contextSelection), policy);
}

export function browserSummaryResponse(
  result: SummaryResponse,
  report: ReportContext,
  selection: ReportContext['contextSelection'],
  fullReport: boolean,
  policy: ProviderRuntimeSnapshot,
): SummaryResponse {
  const value: SummaryResponse = fullReport
    ? {
        ...result,
        sourceSelection: 'all',
        findingCount: report.findingCount,
        coverage: report.coverage,
        ...(selection ? { contextSelection: selection } : {}),
      }
    : selectedResponse(result, report, selection);

  return boundedResponse(value, policy);
}
