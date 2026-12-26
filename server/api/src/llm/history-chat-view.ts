import { reportBinding, type ChatReply, type HistoryHead } from './history-contract.js';
import type { HistoryContext } from './history-context.js';
import type { ChatDelivery } from './history-delivery.js';
import type { HistoryStore } from './history-store.js';
import { providerFailureFromException } from './openrouter-provider.js';
import type { ChatReceipt } from './provider-browser-contract.js';
import type { ReportContext } from './report-contract.js';
import { profileCounts, type availableUsage } from './report-presentation.js';

type Duplicate = NonNullable<ReturnType<HistoryStore['duplicate']>>;
type Answer = { turnId: string; reply: ChatReply; usage: ChatReceipt };
type ChatRequest = { report: ReportContext; expected: { mutationId: string } };

export function chatUsageView(report: ReportContext, read: () => ReturnType<typeof availableUsage>) {
  let usage;
  try {
    usage = read();
  } catch {
    usage = { available: false, admission: { status: 'unavailable' } };
  }

  return { ...reportBinding(report), ...usage };
}

function chatRevision(report: ReportContext, head: Pick<HistoryHead, 'epoch' | 'revision'>) {
  return { ...reportBinding(report), epoch: head.epoch, revision: head.revision };
}

export function duplicateDelivery(report: ReportContext, duplicate: Duplicate, mutationId: string) {
  return {
    ...chatRevision(report, duplicate),
    mutationId,
    turnId: duplicate.id,
    outcome: 'duplicate' as const,
    state: duplicate.state,
  } satisfies ChatDelivery;
}

export function completedChatValue(
  report: ReportContext,
  head: HistoryHead,
  answer: Answer,
  context: HistoryContext,
) {
  return {
    ...chatRevision(report, head),
    turnId: answer.turnId,
    deliveryMode: 'completed-response',
    reply: answer.reply,
    usage: answer.usage,
    ...(report.profile ? { ...profileCounts(report), contextSelection: context.omission } : {}),
  };
}

export function completedDelivery(chat: ChatRequest, head: HistoryHead, answer: Answer): ChatDelivery {
  return {
    ...chatRevision(chat.report, head),
    mutationId: chat.expected.mutationId,
    turnId: answer.turnId,
    outcome: 'completed',
    reply: answer.reply,
    usage: answer.usage,
  };
}

// Only the durable observation of this invocation can establish usage.
export function failedChatView(
  chat: ChatRequest,
  head: HistoryHead,
  turnId: string,
  error: unknown,
  observation: ChatReceipt | undefined,
) {
  const failure = providerFailureFromException(error);
  const binding = {
    ...chatRevision(chat.report, head),
    ...(failure ? { failure } : {}),
    mutationId: chat.expected.mutationId,
    turnId,
    outcome: 'failed' as const,
  };
  const delivery: ChatDelivery = observation
    ? Object.freeze({ ...binding, usage: observation })
    : Object.freeze({ ...binding, receipt: 'unavailable' as const });

  return { value: failure ?? { errorCode: 'LLM_UNAVAILABLE' }, delivery };
}
