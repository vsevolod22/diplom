import {
  HISTORY,
  bytes,
  chatReportSourcesFit,
  contextLimit,
  hashValue,
  type HistoryHead,
  type ReportBinding,
} from './history-contract.js';
import { chatRelevance, sameChatReport } from './chat-relevance.js';
import type { LlmPolicy } from './policy.js';
import { prepareHistory } from './prepared-request.js';
import type { ReportContext, SafeFinding } from './report-context.js';
import {
  SOURCE_ALL_FINDINGS_LIMIT,
  SOURCE_ALL_SELECTION_STRATEGY,
  mandatoryFinding,
} from './summary-context.js';

export type HistoryContext = {
  version: string;
  report: ReportContext;
  history: {
    epoch: string;
    revision: number;
    userTurns: unknown[];
    decisions: unknown[];
    optionalExplanations: unknown[];
  };
  question: string;
  omission: { findings: number; explanations: number; selectedFindingIds: string[] };
};
const OPTIONAL_FINDINGS = 16;
const MAX_PREPARATION_MISSES = OPTIONAL_FINDINGS;
export function selectHistoryContext(
  report: ReportContext,
  head: HistoryHead,
  question: string,
  policy: LlmPolicy,
  inputCeiling: number,
) {
  return selectPreparedHistory(report, head, question, policy.findings, inputCeiling, (context) =>
    prepareHistory(context, policy),
  );
}
export function selectPreparedHistory<T extends { reserve: { input: number } }>(
  report: ReportContext,
  head: HistoryHead,
  question: string,
  maxFindings: number,
  inputCeiling: number,
  prepare: (context: HistoryContext) => T,
  maxCitations: number = HISTORY.citations,
) {
  const sourceAll = report.sourceSelection === 'all';
  const required = report.findings.filter(mandatoryFinding);
  const limit = sourceAll ? Math.min(maxFindings, SOURCE_ALL_FINDINGS_LIMIT) : maxFindings;

  if (required.length > limit || !chatReportSourcesFit({ ...report, findings: required }, maxCitations)) {
    return contextLimit();
  }

  const optionalLimit = Math.min(OPTIONAL_FINDINGS, limit - required.length);
  const { ranked, explanations } = chatRelevance(report, head, question);
  const knownTargets = new Set(
    ranked.filter((row) => mandatoryFinding(row.finding)).flatMap((row) => [...row.targets]),
  );
  const focused: SafeFinding[] = [],
    remaining: SafeFinding[] = [];
  for (const row of ranked) {
    if (mandatoryFinding(row.finding)) {
      continue;
    }

    // Cover distinct explicit targets before using slots on repeated rows for
    // the same CVE/package. Add cited current rows first for an elliptical turn.
    const newTarget = [...row.targets].some((target) => !knownTargets.has(target));

    if (newTarget || row.previous) {
      focused.push(row.finding);
    } else {
      remaining.push(row.finding);
    }

    for (const target of row.targets) {
      knownTargets.add(target);
    }
  }
  const sourceState = (binding: ReportBinding) =>
    sameChatReport(binding, report) ? 'same-report' : 'historical-unresolved';
  const history = {
    epoch: head.epoch,
    revision: head.revision,
    // Even failed/interrupted user turns can contain decision-bearing text.
    userTurns: head.turns.map((t) => ({
      id: t.id,
      text: t.question,
      report: t.report,
      sources: t.reply?.sources ?? [],
      sourceState: sourceState(t.report),
    })),
    decisions: head.decisions.map((d) => ({
      id: d.id,
      mutationId: d.mutationId,
      kind: d.kind,
      text: d.text,
      report: d.report,
      sources: d.sources,
      sourceState: sourceState(d.report),
    })),
  };
  const replyCount = head.turns.filter((t) => t.state === 'completed' && t.reply).length;
  type Explanation = (typeof explanations)[number];
  const tryPrepare = (candidates: SafeFinding[], replies: Explanation[]) => {
    if (!candidates.length) {
      return undefined;
    }

    const findings = [...candidates].sort((a, b) => a.findingId.localeCompare(b.findingId));
    const selectedFindingIds = findings.map((f) => f.findingId);
    const selectedReport = sourceAll
      ? {
          ...report,
          findings,
          contextSelection: {
            totalFindings: report.findingCount,
            selectedFindings: findings.length,
            omittedFindings: report.findingCount - findings.length,
            strategy: SOURCE_ALL_SELECTION_STRATEGY,
            selectedFindingIds,
          },
        }
      : { ...report, findings };
    const optionalExplanations = [...replies].sort((a, b) => a.index - b.index).map((reply) => reply.entry);
    const context: HistoryContext = {
      version: HISTORY.version,
      report: selectedReport,
      question,
      history: { ...history, optionalExplanations },
      omission: {
        findings: (sourceAll ? report.findingCount : report.findings.length) - findings.length,
        explanations: replyCount - replies.length,
        selectedFindingIds,
      },
    };
    try {
      const prepared = prepare(context);

      if (prepared.reserve.input <= inputCeiling) {
        return { context, prepared };
      }
    } catch {
      /* Only optional content may be removed. */
    }

    return undefined;
  };

  const quoteFits = (findings: SafeFinding[]) => chatReportSourcesFit({ ...report, findings }, maxCitations);
  const ordered = [...focused, ...remaining];
  const initial = [...required];
  for (const finding of ordered) {
    if (initial.length === required.length + optionalLimit) {
      break;
    }

    if (quoteFits([...initial, finding])) {
      initial.push(finding);
    }
  }
  const full = tryPrepare(initial, explanations);

  if (full) {
    return full;
  }

  // Keep the accepted context as a base for each trial, so an oversized optional
  // finding or reply cannot evict other, smaller useful data.
  const selected = [...required],
    replies: Explanation[] = [];
  let best = tryPrepare(selected, replies);

  if (required.length && !best) {
    return contextLimit();
  }

  let misses = 0;
  const addFinding = (finding: SafeFinding) => {
    if (selected.length >= required.length + optionalLimit || !quoteFits([...selected, finding])) {
      return;
    }

    const next = tryPrepare([...selected, finding], replies);

    if (next) {
      selected.push(finding);
      best = next;
    } else {
      misses++;
    }
  };
  for (const finding of focused) {
    if (misses >= MAX_PREPARATION_MISSES) {
      break;
    }

    addFinding(finding);
  }
  // The provider requires at least one current, citable finding, even for a
  // coverage question or a follow-up whose original sources are historical.
  let index = 0;
  while (!best && index < remaining.length && misses < MAX_PREPARATION_MISSES) {
    addFinding(remaining[index++]);
  }
  const addReply = (reply: Explanation) => {
    const next = tryPrepare(selected, [...replies, reply]);

    if (next) {
      replies.push(reply);
      best = next;
    }
  };
  for (const reply of explanations.filter((reply) => reply.focused)) {
    addReply(reply);
  }
  for (const finding of remaining.slice(index)) {
    if (selected.length >= required.length + optionalLimit || misses >= MAX_PREPARATION_MISSES) {
      break;
    }

    addFinding(finding);
  }
  for (const reply of explanations.filter((reply) => !reply.focused)) {
    addReply(reply);
  }

  return best ?? contextLimit();
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      freeze(child);
    }
  }

  return value;
}

// Cache contains context only, never response, consent or authorization decisions.
export class PreparedContextCache {
  private readonly entries = new Map<
    string,
    { context: HistoryContext; bytes: number; expires: number; hash: string }
  >();
  private size = 0;
  lookups = 0;
  constructor(private readonly clock = Date.now) {}
  get(key: string, authoritative: HistoryContext): HistoryContext {
    this.lookups++;
    const existing = this.entries.get(key);

    if (
      existing &&
      existing.expires > this.clock() &&
      existing.hash === hashValue(existing.context) &&
      existing.hash === hashValue(authoritative)
    ) {
      this.entries.delete(key);
      this.entries.set(key, existing);

      return existing.context;
    }

    if (existing) {
      this.entries.delete(key);
      this.size -= existing.bytes;
    }

    const context = freeze(JSON.parse(JSON.stringify(authoritative)) as HistoryContext),
      length = bytes(context) + key.length;

    if (length > HISTORY.cacheBytes) {
      return contextLimit();
    }

    for (const [id, entry] of this.entries) {
      if (this.entries.size < HISTORY.cacheEntries && this.size + length <= HISTORY.cacheBytes) {
        break;
      }

      this.entries.delete(id);
      this.size -= entry.bytes;
    }
    this.entries.set(key, {
      context,
      bytes: length,
      expires: this.clock() + HISTORY.cacheMs,
      hash: hashValue(context),
    });
    this.size += length;

    return context;
  }
  clear() {
    this.entries.clear();
    this.size = 0;
  }
}
