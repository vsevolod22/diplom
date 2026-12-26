import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import type { ReportContext, SafeFinding } from './report-context.js';
import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import { exact, invalidChatReply, invalidGroundingReply, invalidLanguageReply, object } from './response.js';
import { safeHistoryFinding } from './history-sources.js';
import {
  advisoryGroundingWitness,
  localizeSourceChatTerms,
  russianHumanText,
  unsupportedStaticClaim,
  withoutSourceIdentities,
  withoutSourceOmissionCounts,
} from './russian-text.js';
import { remediationGroundingRejection, publicReportLanguageFailure } from './remediation-identifiers.js';
import { diagnose } from './provider-diagnostic.js';
import { BadGatewayException } from '@nestjs/common';
import { CHAT_SOURCE_BUDGET, chatSourcesWithinBudget } from './chat-source-budget.js';
import { validChatReceipt, type ChatReceipt } from './provider-browser-contract.js';

// Chat history is namespaced by report family. The image default is the original
// [owner, scanId] key so existing rows remain byte-identical; GitHub source chat
// uses a third component and can never collide with an image scan UUID.
export const SOURCE_HISTORY_NAMESPACE = 'github-commit';
export const HISTORY = Object.freeze({
  version: 'owner-history-v1',
  questionBytes: 2048,
  bodyBytes: 8192,
  scopeBytes: 524288,
  turns: 256,
  decisions: 128,
  references: 4096,
  heads: 128,
  dbBytes: 8388608,
  sidecarBytes: 16777216,
  diskHeadroom: 134217728,
  busyMs: 100,
  replyBytes: 16384,
  citations: 32,
  citationBytes: CHAT_SOURCE_BUDGET.citationBytes,
  sourcesBytes: CHAT_SOURCE_BUDGET.sourcesBytes,
  completionReserve: 102400,
  cacheEntries: 128,
  cacheBytes: 4194304,
  cacheMs: 60000,
});
export const historyUnavailable = (): never => {
  throw new ServiceUnavailableException({ errorCode: 'LLM_HISTORY_UNAVAILABLE' });
};
export const historyConflict = (): never => {
  throw new ConflictException({ errorCode: 'LLM_HISTORY_CONFLICT' });
};
export const historyCapacity = (): never => {
  throw new ConflictException({ errorCode: 'LLM_HISTORY_CAPACITY' });
};
export const invalidHistoryRequest = (): never => {
  throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
};
export const contextLimit = (): never => {
  throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
};
export const hashValue = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
export function cleanText(value: unknown, ceiling: number = HISTORY.questionBytes): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    Buffer.byteLength(value) > ceiling ||
    // Bounded labelled-text rejection, including pasted quoted KV; not general DLP or JSON escape decoding.
    /\b(?:Bearer|Basic)\s+[A-Za-z0-9_+/=.-]+|(?:\b|_)(?:authorization|credentials?|password|passwd|api[_-]?key|access[_-]?key|private[_-]?key|token|secret)\s*(?:\\?["']\s*)?(?:[:=]|\bis\b)|["'](?:Results|Vulnerabilities|Secrets|RegistryConfig|InstalledVersion|SecretAccessKey|Env)["']\s*:/iu.test(
      value,
    ) ||
    // eslint-disable-next-line no-control-regex -- Intentionally reject control characters in untrusted chat text.
    /[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>]|CANARY|[a-z][a-z0-9+.-]*:\/\/|javascript:|data:|file:|www\.|[A-Za-z0-9_+/=-]{40,}|\b(?:Bearer|password|api[_-]?key|token|secret)\s*[:=]|\b(?:sk-|sk-or-|AKIA)[A-Za-z0-9_-]+/iu.test(
      value,
    )
  ) {
    return invalidHistoryRequest();
  }

  return value;
}
// User questions are plain text. No address is fetched; keep strict cleanText
// for model output, accepted decisions and translations.
export function cleanQuestion(value: unknown): string {
  if (
    typeof value !== 'string' ||
    Buffer.byteLength(value) > HISTORY.questionBytes ||
    /\b(?:https?:\/\/|www\.)[^/\s?#]*@/iu.test(value)
  ) {
    return invalidHistoryRequest();
  }

  cleanText(value.replace(/\b(?:https?:\/\/|www\.)/giu, 'URL '));

  return value;
}
export type ReportBinding = Pick<ReportContext, 'scanId' | 'digest' | 'platform' | 'reportVersion'>;
export function reportBinding(report: ReportContext): ReportBinding {
  return {
    scanId: report.scanId,
    digest: report.digest,
    platform: report.platform,
    reportVersion: report.reportVersion,
  };
}
export type Source = ReportBinding & { finding: SafeFinding };
export type ChatReply = ReportBinding & { kind: 'hypothesis'; text: string; sources: Source[] };
export type Turn = {
  id: string;
  mutationId: string;
  state: 'pending' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
  question: string;
  report: ReportBinding;
  createdAt: number;
  inputHash: string;
  consentPolicyVersion: string;
  requestHash: string;
  reply?: ChatReply;
  // Durable receipt recorded with the committed answer. Older replies lack it and stay explicitly unavailable.
  usage?: ChatReceipt;
};
export function mutationInputHash(
  scanId: string,
  expected: { epoch: string; revision: number; mutationId: string; reportVersion: string },
  question: string,
  consentPolicyVersion: string,
  grantRevision?: string,
): string {
  return hashValue([
    'history-chat-input-v1',
    'chat',
    scanId,
    expected.epoch,
    expected.revision,
    expected.mutationId,
    expected.reportVersion,
    question,
    true,
    consentPolicyVersion,
    ...(grantRevision === undefined ? [] : [grantRevision]),
  ]);
}
export type Decision = {
  id: string;
  mutationId: string;
  kind: 'user-decision';
  text: string;
  report: ReportBinding;
  sources: Source[];
};
export type Pending = {
  id: string;
  sessionId: string;
  generation: number;
  accessIncarnation: string;
  policyVersion: string;
  deadline: number;
  requestHash: string;
  reservation?: string;
};
export type HistoryHead = {
  epoch: string;
  revision: number;
  turns: Turn[];
  decisions: Decision[];
  pending: Pending | null;
};
// A missing scope has a stable, stateless revision-0 token. It is not authority:
// authorization/report/session checks and the write transaction remain mandatory.
// Restored-lineage incarnation rotation invalidates even never-materialized heads.
export function emptyHistoryHead(incarnation: string, scope: string): HistoryHead {
  const hash = hashValue(['history-empty-v1', incarnation, scope]);
  const epoch = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;

  return { epoch, revision: 0, turns: [], decisions: [], pending: null };
}
export type PublicTurn = Pick<
  Turn,
  'id' | 'mutationId' | 'state' | 'question' | 'report' | 'createdAt' | 'reply' | 'usage'
>;
function publicTurn(turn: Turn): PublicTurn {
  return {
    id: turn.id,
    mutationId: turn.mutationId,
    state: turn.state,
    question: turn.question,
    report: turn.report,
    createdAt: turn.createdAt,
    ...(turn.state === 'completed' && turn.reply ? { reply: turn.reply } : {}),
    ...(turn.state === 'completed' && turn.usage ? { usage: turn.usage } : {}),
  };
}

export function publicHistory(head: HistoryHead) {
  return {
    epoch: head.epoch,
    revision: head.revision,
    turns: head.turns.map(publicTurn),
    decisions: head.decisions,
    pending: head.pending ? { turnId: head.pending.id, state: 'pending' as const } : null,
    retention:
      'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
  };
}
// Supported report bindings are fixed-width ASCII (UUID36/digest71/platform11/version64).
// This measures the exact envelope overhead, never substitutes authorization or report content.
const budgetBinding: ReportBinding = Object.freeze({
  scanId: '00000000-0000-0000-0000-000000000000',
  digest: `sha256:${'0'.repeat(64)}`,
  platform: 'linux/amd64',
  reportVersion: '0'.repeat(64),
});
export function historyProjection(head: HistoryHead, binding: ReportBinding = budgetBinding) {
  return { ...binding, ...publicHistory(head) };
}
// Every possible citation subset must fit before dispatch, not just the subset
// the model eventually chooses. Keep mandatory findings intact on refusal.
export function chatReportSourcesFit(
  report: ReportContext,
  maxCitations: number = HISTORY.citations,
): boolean {
  if (!Number.isSafeInteger(maxCitations) || maxCitations < 1 || maxCitations > HISTORY.citations) {
    return false;
  }

  const sizes = report.findings.map((finding) => bytes({ ...reportBinding(report), finding }));

  return (
    sizes.every((size) => size <= HISTORY.citationBytes) &&
    sizes
      .sort((a, b) => b - a)
      .slice(0, maxCitations)
      .reduce((sum, size) => sum + size, 0) <= HISTORY.sourcesBytes
  );
}
export function validateChatReply(value: unknown, report: ReportContext, requireRussian = false): ChatReply {
  if (!exact(value, ['scanId', 'digest', 'platform', 'reportVersion', 'text', 'citations'])) {
    return invalidChatReply('chat_shape');
  }

  if (!Object.entries(reportBinding(report)).every(([key, entry]) => value[key] === entry)) {
    return invalidChatReply('chat_binding');
  }

  if (!Array.isArray(value.citations) || value.citations.some((id) => typeof id !== 'string')) {
    return invalidChatReply('chat_citation_type');
  }

  if (value.citations.length < 1 || value.citations.length > HISTORY.citations) {
    return invalidChatReply('chat_citation_count');
  }

  if (new Set(value.citations).size !== value.citations.length) {
    return invalidChatReply('chat_citation_duplicate');
  }

  let text: string;
  try {
    text = cleanText(value.text, HISTORY.replyBytes);
  } catch {
    return invalidChatReply('chat_text');
  }

  if (requireRussian && report.sourceSelection === 'all') {
    text = localizeSourceChatTerms(text, report);
  }

  const sources = value.citations.map((id) => {
    const finding = report.findings.find((f) => f.findingId === id);

    if (!finding) {
      return invalidChatReply('chat_citation_unknown');
    }

    const source = { ...reportBinding(report), finding };

    if (bytes(source) > HISTORY.citationBytes) {
      return invalidChatReply('chat_source_bytes');
    }

    return source;
  });

  if (!chatSourcesWithinBudget(sources)) {
    return invalidChatReply('chat_sources_bytes');
  }

  const evidence = sources.map((source) => source.finding);
  const isPublic = report.profile === PUBLIC_IMAGE_PROFILE;

  if (
    requireRussian &&
    (isPublic || report.platform === 'source') &&
    unsupportedStaticClaim(text, evidence)
  ) {
    return invalidChatReply('chat_narrative');
  }

  const groundingFailure = isPublic ? remediationGroundingRejection(text, evidence) : undefined;

  if (groundingFailure) {
    return invalidGroundingReply(groundingFailure.predicate, 0, groundingFailure.witness);
  }

  const advisoryEvidence = report.sourceSelection === 'all' ? evidence.map((f) => f.advisoryId) : evidence;
  const advisoryFailure = requireRussian ? advisoryGroundingWitness(text, advisoryEvidence) : undefined;

  if (advisoryFailure) {
    return invalidGroundingReply('advisory_identifier', 0, advisoryFailure);
  }

  if (requireRussian && report.sourceSelection === 'all') {
    const prose = withoutSourceIdentities(withoutSourceOmissionCounts(text, report), evidence);

    if (/\d+\.\d+/u.test(prose)) {
      return invalidGroundingReply('unmasked_dotted_number', 0);
    }

    if (/\p{N}/u.test(prose)) {
      return invalidGroundingReply('version_label', 0);
    }

    if (!russianHumanText(prose, '')) {
      throw diagnose(
        new BadGatewayException({ errorCode: 'LLM_INVALID_RESPONSE' }),
        'language',
        'not_russian',
      );
    }
  } else if (requireRussian && isPublic) {
    const languageFailure = publicReportLanguageFailure(text, evidence);

    if (languageFailure) {
      return invalidLanguageReply(languageFailure, 0);
    }
  } else if (requireRussian && !russianHumanText(text, JSON.stringify(evidence))) {
    throw diagnose(new BadGatewayException({ errorCode: 'LLM_INVALID_RESPONSE' }), 'language', 'not_russian');
  }

  return { ...reportBinding(report), kind: 'hypothesis', text, sources };
}

const bindingKeys = ['scanId', 'digest', 'platform', 'reportVersion'];
const turnKeys = [
  'id',
  'mutationId',
  'state',
  'question',
  'report',
  'createdAt',
  'inputHash',
  'consentPolicyVersion',
  'requestHash',
];
const pendingKeys = [
  'id',
  'sessionId',
  'generation',
  'accessIncarnation',
  'policyVersion',
  'deadline',
  'requestHash',
];

function validHistoryBinding(b: unknown): b is ReportBinding {
  return (
    object(b) &&
    exact(b, bindingKeys) &&
    isId(b.scanId) &&
    typeof b.digest === 'string' &&
    /^sha256:[a-f0-9]{64}$/.test(b.digest) &&
    (b.platform === 'linux/amd64' || b.platform === 'source') &&
    typeof b.reportVersion === 'string' &&
    /^[a-f0-9]{64}$/.test(b.reportVersion)
  );
}

function validHistorySource(source: unknown, report: ReportBinding) {
  return (
    object(source) &&
    exact(source, [...bindingKeys, 'finding']) &&
    validHistoryBinding({
      scanId: source.scanId,
      digest: source.digest,
      platform: source.platform,
      reportVersion: source.reportVersion,
    }) &&
    safeHistoryFinding(source.finding) &&
    Object.entries(report).every(([key, v]) => source[key] === v) &&
    bytes(source) <= HISTORY.citationBytes
  );
}

type StoredEntry = Record<string, unknown> & { report: ReportBinding };
type CheckSources = (sources: unknown, report: ReportBinding) => boolean;

function validateCompletedTurn(entry: StoredEntry, sources: CheckSources) {
  if (
    !exact(entry.reply, [...bindingKeys, 'kind', 'text', 'sources']) ||
    entry.reply.kind !== 'hypothesis' ||
    !Array.isArray(entry.reply.sources) ||
    !entry.reply.sources.length ||
    !sources(entry.reply.sources, entry.report) ||
    !Object.entries(entry.report).every(
      ([k, v]) => entry.reply && (entry.reply as Record<string, unknown>)[k] === v,
    )
  ) {
    return historyUnavailable();
  }

  if (entry.usage !== undefined && !validChatReceipt(entry.usage)) {
    return historyUnavailable();
  }

  try {
    cleanText(entry.reply.text, HISTORY.replyBytes);
  } catch {
    return historyUnavailable();
  }
}

function validateStoredTurn(entry: StoredEntry, sources: CheckSources) {
  const keys =
    entry.state === 'completed'
      ? [...turnKeys, 'reply', ...(entry.usage !== undefined ? ['usage'] : [])]
      : turnKeys;

  if (
    !exact(entry, keys) ||
    ![entry.inputHash, entry.consentPolicyVersion, entry.requestHash].every(
      (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v),
    ) ||
    !['pending', 'completed', 'failed', 'cancelled', 'interrupted'].includes(String(entry.state)) ||
    !Number.isSafeInteger(entry.createdAt) ||
    (entry.createdAt as number) < 0
  ) {
    return historyUnavailable();
  }

  if (entry.state === 'completed') {
    validateCompletedTurn(entry, sources);
  } else if (entry.reply !== undefined || entry.usage !== undefined) {
    return historyUnavailable();
  }
}

function validateEntryIdentity(
  entry: unknown,
  ids: Set<string>,
  mutationIds: Set<string>,
): asserts entry is StoredEntry {
  if (
    !object(entry) ||
    !isId(entry.id) ||
    !isId(entry.mutationId) ||
    ids.has(entry.id) ||
    mutationIds.has(entry.mutationId) ||
    !validHistoryBinding(entry.report)
  ) {
    return historyUnavailable();
  }

  ids.add(entry.id);
  mutationIds.add(entry.mutationId);
}

function validateHistoryEntries(entries: unknown[]) {
  const mutationIds = new Set<string>();
  const ids = new Set<string>();
  let refs = 0;
  const sources: CheckSources = (s, report) =>
    Array.isArray(s) &&
    chatSourcesWithinBudget(s) &&
    new Set(s.map((source) => (object(source) && object(source.finding) ? source.finding.findingId : null)))
      .size === s.length &&
    s.every((source) => {
      refs++;

      return validHistorySource(source, report);
    });

  for (const entry of entries) {
    validateEntryIdentity(entry, ids, mutationIds);

    try {
      if ('question' in entry) {
        cleanQuestion(entry.question);
      } else {
        cleanText(entry.text);
      }
    } catch {
      return historyUnavailable();
    }

    if ('question' in entry) {
      validateStoredTurn(entry, sources);
    } else if (
      !exact(entry, ['id', 'mutationId', 'kind', 'text', 'report', 'sources']) ||
      entry.kind !== 'user-decision' ||
      !sources(entry.sources, entry.report)
    ) {
      return historyUnavailable();
    }
  }

  // Corrupt entries take precedence over the aggregate reference limit.
  if (refs > HISTORY.references) {
    return historyCapacity();
  }
}

function invalidPendingMetadata(p: Record<string, unknown>) {
  return (
    !/^[a-f0-9]{32}$/.test(String(p.sessionId)) ||
    !Number.isSafeInteger(p.generation) ||
    (p.generation as number) <= 0 ||
    !Number.isSafeInteger(p.deadline) ||
    (p.deadline as number) < 0 ||
    !/^[a-f0-9]{32}$/.test(String(p.accessIncarnation)) ||
    !/^[a-f0-9]{64}$/.test(String(p.policyVersion)) ||
    !/^[a-f0-9]{64}$/.test(String(p.requestHash)) ||
    (p.reservation !== undefined && !isId(p.reservation))
  );
}

export function validateHead(value: unknown): asserts value is HistoryHead {
  if (
    !exact(value, ['epoch', 'revision', 'turns', 'decisions', 'pending']) ||
    !isId(value.epoch) ||
    !Number.isSafeInteger(value.revision) ||
    (value.revision as number) < 0 ||
    !Array.isArray(value.turns) ||
    !Array.isArray(value.decisions) ||
    value.turns.length > HISTORY.turns ||
    value.decisions.length > HISTORY.decisions ||
    (value.pending !== null && !object(value.pending))
  ) {
    return historyUnavailable();
  }

  validateHistoryEntries([...value.turns, ...value.decisions]);

  const p = value.pending;

  if (
    p !== null &&
    (!exact(p, p.reservation === undefined ? pendingKeys : [...pendingKeys, 'reservation']) ||
      !isId(p.id) ||
      !value.turns.some((t) => t.id === p.id && t.state === 'pending') ||
      invalidPendingMetadata(p))
  ) {
    return historyUnavailable();
  }

  if (value.turns.filter((t) => t.state === 'pending').length !== (p ? 1 : 0)) {
    return historyUnavailable();
  }

  if (p) {
    const turn = value.turns.find((t) => t.id === p.id)!;

    if (turn.consentPolicyVersion !== p.policyVersion || turn.requestHash !== p.requestHash) {
      return historyUnavailable();
    }
  }

  if (
    bytes(value) > HISTORY.scopeBytes ||
    bytes(historyProjection(value as HistoryHead)) > HISTORY.scopeBytes
  ) {
    return historyCapacity();
  }
}
