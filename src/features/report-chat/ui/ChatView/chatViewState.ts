import {
  sameChatBinding,
  type ChatContext,
  type ChatHistory,
  type ChatReadiness,
} from '@/shared/api/scans/llmChatContract';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { clarifyCitedPackageNames } from '@/features/report-sources';
import { chatAnswerText, citedChatFacts } from '../../model/chatAnswerText';
import { readinessMessages } from '../../model/chatPresentation';

export type ChatAction = { disabled: boolean; onClick: () => void };

export function asksAboutScore(status: ScanStatus, question: string) {
  return (
    status.platform !== 'source' &&
    (status.state === 'completed' || status.state === 'partial') &&
    /(?<!\p{L})(?:индекс(?:а|у|ом|е)?|балл(?:а|ов|ы|у|е)?|оценк[ауи]\s+(?:безопасности|\d+\s*\/\s*100))(?!\p{L})/iu.test(
      question,
    )
  );
}

function connectionLabel(message: string) {
  return message === readinessMessages['accounting-configuration-required']
    ? readinessMessages['configuration-required']
    : message;
}

export function chatConnection(connection: string, readiness: ChatReadiness | null) {
  const connectionText = connectionLabel(connection);
  const blockers = new Set<string>();
  for (const blocker of readiness?.blockers ?? []) {
    const label = connectionLabel(readinessMessages[blocker]);

    if (label !== connectionText) {
      blockers.add(label);
    }
  }

  return { connectionText, otherBlockers: [...blockers] };
}

export function presentTurn(
  turn: ChatHistory['turns'][number],
  context: ChatContext,
  latestSources?: SummarySource[],
) {
  if (turn.state !== 'completed') {
    // Fallback findings only belong to the last unsuccessful turn of this report.
    const sources =
      turn.state !== 'pending' && latestSources && sameChatBinding(turn.report, context)
        ? latestSources
        : undefined;

    return { ...turn, sources };
  }

  const { reply } = turn;
  const facts = citedChatFacts(reply.sources, context);
  const text = clarifyCitedPackageNames(
    chatAnswerText(reply.text),
    reply.sources.map(({ finding }) => finding),
  );

  return {
    ...turn,
    reply: {
      text,
      facts,
      sources: reply.sources,
      copyText: facts.length ? `${text}\n\nИз отчёта:\n${facts.join('\n')}` : text,
    },
  };
}
