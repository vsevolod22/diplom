import {
  sameChatBinding,
  verifiedChatSources,
  type ChatContext,
  type ChatHistory,
} from '@/shared/api/scans/llmChatContract';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { LlmUsage } from '@/shared/api/scans/llmUsageClient';
import { invalidatesChatSnapshot } from './chatContext';

export type ChatSnapshot = {
  context: ChatContext;
  history: ChatHistory;
  usage: LlmUsage | null;
  sources: SummarySource[];
};

// Validate the fetched contents before the coordinator rechecks the context.
export function chatSnapshotContentError(
  context: ChatContext,
  history: ChatHistory,
  sources: SummarySource[],
  publicReport: boolean,
): 'STALE' | 'INVALID' | null {
  if (publicReport && sources.length !== context.findingCount) {
    return 'STALE';
  }

  if (
    history.epoch !== context.epoch ||
    history.revision !== context.revision ||
    !!history.pending !== context.pending
  ) {
    return 'STALE';
  }

  for (const turn of history.turns) {
    if (
      turn.state === 'completed' &&
      sameChatBinding(turn.report, context) &&
      !verifiedChatSources(turn.reply, sources)
    ) {
      return 'INVALID';
    }
  }
  for (const entry of history.decisions) {
    if (
      sameChatBinding(entry.report, context) &&
      entry.sources.some(
        (source) =>
          !sources.some((s) => s.findingId === source.finding.findingId && s.check === source.finding.check),
      )
    ) {
      return 'INVALID';
    }
  }

  return null;
}

export function retainedDecisionSources(previous: ChatSnapshot | null, next: ChatSnapshot, ids: string[]) {
  if (!previous || invalidatesChatSnapshot(previous.context, next.context)) {
    return [];
  }

  return ids.filter((id) => {
    const before = previous.sources.find((source) => source.findingId === id);
    const after = next.sources.find((source) => source.findingId === id);

    return before && after && JSON.stringify(before) === JSON.stringify(after);
  });
}
