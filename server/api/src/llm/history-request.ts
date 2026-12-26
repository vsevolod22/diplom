import { ForbiddenException } from '@nestjs/common';
import {
  HISTORY,
  bytes,
  cleanQuestion,
  cleanText,
  invalidHistoryRequest,
  isId,
  reportBinding,
} from './history-contract.js';
import { chatSourcesWithinBudget } from './chat-source-budget.js';
import type { ReportContext } from './report-contract.js';
import { exact } from './response.js';

export class ChatConsentRequired extends ForbiddenException {
  constructor() {
    super({ errorCode: 'LLM_CONSENT_REQUIRED' });
  }
}

function expectedMutation(body: Record<string, unknown>) {
  if (
    !isId(body.epoch) ||
    !isId(body.mutationId) ||
    !Number.isSafeInteger(body.revision) ||
    (body.revision as number) < 0 ||
    typeof body.reportVersion !== 'string' ||
    !/^[a-f0-9]{64}$/.test(body.reportVersion)
  ) {
    return invalidHistoryRequest();
  }

  return { epoch: body.epoch, revision: body.revision as number, mutationId: body.mutationId };
}

export function decisionRequest(input: unknown) {
  if (!exact(input, ['epoch', 'revision', 'mutationId', 'reportVersion', 'text', 'findingIds'])) {
    return invalidHistoryRequest();
  }

  const expected = expectedMutation(input);
  const text = cleanText(input.text);

  if (
    !Array.isArray(input.findingIds) ||
    input.findingIds.length > HISTORY.citations ||
    new Set(input.findingIds).size !== input.findingIds.length ||
    input.findingIds.some((id) => typeof id !== 'string')
  ) {
    return invalidHistoryRequest();
  }

  return { input, expected, text, findingIds: input.findingIds as string[] };
}

// Resolve citations only after the duplicate lookup, against the currently owned report.
export function decisionSources(report: ReportContext, findingIds: string[]) {
  const sources = findingIds.map((id) => {
    const finding = report.findings.find((f) => f.findingId === id);

    if (!finding) {
      return invalidHistoryRequest();
    }

    const source = { ...reportBinding(report), finding };

    if (bytes(source) > HISTORY.citationBytes) {
      return invalidHistoryRequest();
    }

    return source;
  });

  if (!chatSourcesWithinBudget(sources)) {
    return invalidHistoryRequest();
  }

  return sources;
}

function requireChatConsent(
  input: Record<string, unknown>,
  requiresSavedConsent: boolean,
): asserts input is Record<string, unknown> & { consent: Record<string, unknown> } {
  const fields = requiresSavedConsent
    ? ['accepted', 'policyVersion', 'grantRevision']
    : ['accepted', 'policyVersion'];

  if (!exact(input.consent, fields) || input.consent.accepted !== true) {
    throw new ChatConsentRequired();
  }
}

export function chatRequest(input: unknown, requiresSavedConsent: boolean) {
  if (!exact(input, ['epoch', 'revision', 'mutationId', 'reportVersion', 'question', 'consent'])) {
    return invalidHistoryRequest();
  }

  const expected = expectedMutation(input);
  const question = cleanQuestion(input.question);
  requireChatConsent(input, requiresSavedConsent);
  let grantRevision: string | undefined;

  if (requiresSavedConsent) {
    const revision = input.consent.grantRevision;

    if (typeof revision !== 'string' || revision.length !== 32 || /[^a-f0-9]/.test(revision)) {
      throw new ChatConsentRequired();
    }

    grantRevision = revision;
  }

  return { input, expected, question, grantRevision };
}
