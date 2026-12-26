import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import { chatSourcesWithinBudget } from './chat-source-budget.js';
import type { HistoryContext } from './history-context.js';
import { HISTORY, cleanQuestion, cleanText, isId } from './history-contract.js';
import { safeHistoryFinding } from './history-sources.js';
import type { ReportContext } from './report-contract.js';
import { exact, object } from './response.js';

type RejectInput = () => never;
const MAX_FINDINGS = 1000;
const bindingKeys = ['scanId', 'digest', 'platform', 'reportVersion'];
const sourceKeys = [...bindingKeys, 'finding'];
const reportChecks = ['config', 'secret', 'vuln', 'sbom'];
const optionalImageKeys = ['profile', 'findingCounts', 'identifierCounts', 'contextSelection'];
export const REPORT_BINDING_KEYS = Object.freeze(bindingKeys);
export const MAX_CHAT_CITATIONS = 3;

const digest = (value: unknown) => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const hash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const count = (value: unknown, max: number) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;

// Inspect data descriptors before serialization so getters and toJSON never run.
export function snapshot<T>(value: T, limit: number, fail: RejectInput): T {
  let bytes = 0;
  let nodes = 0;
  const active = new Set<object>();
  function consume(size: number) {
    bytes += size;

    if (bytes > limit) {
      return fail();
    }
  }

  function cloneEntries(source: object, depth: number) {
    const descriptors = Object.getOwnPropertyDescriptors(source);

    if (Object.getOwnPropertySymbols(source).length) {
      return fail();
    }

    const entries: [string, unknown][] = [];
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (Array.isArray(source) && key === 'length') {
        continue;
      }

      if (!descriptor.enumerable || !('value' in descriptor)) {
        return fail();
      }

      consume(Buffer.byteLength(key));
      entries.push([key, clone(descriptor.value, depth + 1)]);
    }

    return entries;
  }

  function clone(item: unknown, depth: number): unknown {
    if (++nodes > 32_768 || depth > 24) {
      return fail();
    }

    consume(8);

    if (typeof item === 'string') {
      consume(Buffer.byteLength(item));

      return item;
    }

    if (item === null || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item))) {
      return item;
    }

    if ((!Array.isArray(item) && !object(item)) || active.has(item)) {
      return fail();
    }

    active.add(item);
    const entries = cloneEntries(item, depth);
    active.delete(item);

    if (Array.isArray(item)) {
      if (entries.length !== item.length || entries.some(([key], index) => key !== String(index))) {
        return fail();
      }

      return Object.freeze(entries.map(([, entry]) => entry));
    }

    return Object.freeze(Object.fromEntries(entries));
  }

  const result = clone(value, 0) as T;

  if (Buffer.byteLength(JSON.stringify(result)) > limit) {
    return fail();
  }

  return result;
}

function matchesBinding(value: unknown, platform: string): boolean {
  return (
    object(value) &&
    isId(value.scanId) &&
    digest(value.digest) &&
    value.platform === platform &&
    hash(value.reportVersion)
  );
}

function validImageHeader(report: ReportContext) {
  const keys = [
    ...bindingKeys,
    'state',
    'attempt',
    'requestedChecks',
    'coverage',
    'findings',
    'findingCount',
    'checkedIsNotSafe',
    'omittedEvidence',
    ...optionalImageKeys.filter((key) => Object.hasOwn(report, key)),
  ];

  return (
    exact(report, keys) &&
    matchesBinding(report, 'linux/amd64') &&
    (report.profile === undefined || report.profile === PUBLIC_IMAGE_PROFILE) &&
    ['completed', 'partial', 'failed', 'cancelled'].includes(report.state) &&
    count(report.attempt, Number.MAX_SAFE_INTEGER)
  );
}

function validImageChecks(report: ReportContext) {
  const checks = report.requestedChecks;

  return (
    Array.isArray(checks) &&
    checks.length > 0 &&
    new Set(checks).size === checks.length &&
    checks.every((check) => reportChecks.includes(check)) &&
    exact(report.coverage, reportChecks) &&
    report.checkedIsNotSafe === true
  );
}

function findingIds(report: ReportContext) {
  return report.findings.map((finding) => finding.findingId);
}

function validImageFindings(report: ReportContext, limit: number) {
  return (
    count(report.findingCount, MAX_FINDINGS) &&
    Array.isArray(report.findings) &&
    report.findings.length > 0 &&
    report.findings.length <= limit &&
    report.findings.length <= report.findingCount &&
    report.findings.every((finding) => safeHistoryFinding(finding)) &&
    new Set(findingIds(report)).size === report.findings.length
  );
}

export function checkImageReport(report: ReportContext, limit: number, fail: RejectInput): void {
  if (!validImageHeader(report) || !validImageChecks(report) || !validImageFindings(report, limit)) {
    return fail();
  }

  if (
    report.profile === undefined &&
    (report.contextSelection !== undefined ||
      report.findingCounts !== undefined ||
      report.identifierCounts !== undefined ||
      report.findings.some((f) => 'identifierKind' in f || 'packageName' in f) ||
      report.omittedEvidence !==
        'All free text, URLs, credentials, env, package strings and raw output excluded')
  ) {
    return fail();
  }

  if (
    report.profile === PUBLIC_IMAGE_PROFILE &&
    report.omittedEvidence !==
      'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts'
  ) {
    return fail();
  }
}

function boundedList(value: unknown, limit: number) {
  return Array.isArray(value) && value.length <= limit;
}

function validHistoryHeader(history: HistoryContext['history']) {
  return (
    exact(history, ['epoch', 'revision', 'userTurns', 'decisions', 'optionalExplanations']) &&
    isId(history.epoch) &&
    count(history.revision, Number.MAX_SAFE_INTEGER) &&
    boundedList(history.userTurns, HISTORY.turns) &&
    boundedList(history.decisions, HISTORY.decisions) &&
    boundedList(history.optionalExplanations, HISTORY.turns)
  );
}

function validOmission(omission: HistoryContext['omission'], report: ReportContext) {
  return (
    exact(omission, ['findings', 'explanations', 'selectedFindingIds']) &&
    count(omission.findings, MAX_FINDINGS) &&
    count(omission.explanations, HISTORY.turns) &&
    Array.isArray(omission.selectedFindingIds) &&
    JSON.stringify(omission.selectedFindingIds) === JSON.stringify(findingIds(report)) &&
    omission.findings === report.findingCount - report.findings.length
  );
}

function validHistorySources(value: unknown, platform: string) {
  return (
    Array.isArray(value) &&
    chatSourcesWithinBudget(value) &&
    value.every(
      (source) =>
        exact(source, sourceKeys) && matchesBinding(source, platform) && safeHistoryFinding(source.finding),
    )
  );
}

const entryFields = ['text', 'report', 'sources', 'sourceState'];
const entryKeys = {
  turn: ['id', ...entryFields],
  decision: ['id', 'mutationId', 'kind', ...entryFields],
};

function checkEntry(entry: unknown, kind: keyof typeof entryKeys, platform: string, fail: RejectInput) {
  if (
    !exact(entry, entryKeys[kind]) ||
    !isId(entry.id) ||
    !exact(entry.report, bindingKeys) ||
    !matchesBinding(entry.report, platform) ||
    !validHistorySources(entry.sources, platform) ||
    !['same-report', 'historical-unresolved'].includes(String(entry.sourceState))
  ) {
    return fail();
  }

  if (kind === 'turn') {
    cleanQuestion(entry.text);

    return;
  }

  if (!isId(entry.mutationId) || entry.kind !== 'user-decision') {
    return fail();
  }

  cleanText(entry.text);
}

// The provider has already validated the report and its permitted scan scope.
export function checkHistory(context: HistoryContext, platform: string, fail: RejectInput): void {
  const { history, omission } = context;

  if (
    !['linux/amd64', 'source'].includes(platform) ||
    !exact(context, ['version', 'report', 'history', 'question', 'omission']) ||
    context.version !== HISTORY.version ||
    !validHistoryHeader(history) ||
    !validOmission(omission, context.report)
  ) {
    return fail();
  }

  cleanQuestion(context.question);
  for (const turn of history.userTurns) {
    checkEntry(turn, 'turn', platform, fail);
  }
  for (const decision of history.decisions) {
    checkEntry(decision, 'decision', platform, fail);
  }
  for (const entry of history.optionalExplanations) {
    if (!exact(entry, ['id', 'text', 'kind']) || !isId(entry.id) || entry.kind !== 'hypothesis') {
      return fail();
    }

    cleanText(entry.text, HISTORY.replyBytes);
  }
}
