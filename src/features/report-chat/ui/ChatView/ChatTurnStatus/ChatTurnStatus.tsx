import type { ChatHistory } from '@/shared/api/scans/llmChatContract';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import { Button } from '@/shared/ui/actions/Button';
import { checkLabels, sourceLabel } from '../../../model/chatPresentation';
import type { ChatAction } from '../chatViewState';

type Props = {
  state: Exclude<ChatHistory['turns'][number]['state'], 'completed'>;
  sources?: SummarySource[];
  action?: ChatAction;
};

const turnMessages = {
  pending: 'Запрос ещё выполняется. Обновите историю позже.',
  cancelled: 'Запрос отменён.',
  failed: 'Не удалось получить ответ.',
  interrupted: 'Запрос прерван.',
};

function packageSuffix(source: SummarySource) {
  if (source.check !== 'vuln' || !source.packageName) {
    return null;
  }

  return ` · ${source.packageName}${source.installedVersion ? `@${source.installedVersion}` : ''}`;
}

export function ChatTurnStatus({ state, sources, action }: Props) {
  const waiting = state === 'pending';

  return (
    <div className="scan-chat-turn-status" role={waiting ? 'status' : undefined}>
      <p>{turnMessages[state]}</p>
      {sources?.length ? (
        <details className="scan-chat-facts">
          <summary>Находки отчёта без ИИ ({sources.length})</summary>
          <ul>
            {sources.slice(0, 3).map((source) => (
              <li key={source.findingId}>
                {checkLabels[source.check]}: {sourceLabel(source.label)}
                {packageSuffix(source)}
              </li>
            ))}
          </ul>
          {sources.length > 3 ? <small>Показаны первые три находки. Остальные — в отчёте.</small> : null}
        </details>
      ) : null}
      {action ? (
        <Button type="button" variant="secondary" disabled={action.disabled} onClick={action.onClick}>
          {waiting ? 'Обновить историю' : 'Подготовить повтор вопроса'}
        </Button>
      ) : null}
    </div>
  );
}
