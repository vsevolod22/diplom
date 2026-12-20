import type { useScanChat } from '@/features/report-chat/model/useScanChat';
import { sourceLabel } from '@/features/report-chat/model/chatPresentation';
import { validChatText } from '@/shared/api/scans/llmChatContract';

type Model = Pick<
  ReturnType<typeof useScanChat>,
  | 'snapshot'
  | 'context'
  | 'available'
  | 'decision'
  | 'setDecision'
  | 'selectedIds'
  | 'setSelectedIds'
  | 'mutate'
>;

// Test-only probe for retained controller state/CAS/source fences. These controls
// are deliberately NOT part of ChatView or available in the product anymore.
export function LegacyDecisionController(model: Model) {
  if (!model.snapshot || !model.context) {
    return null;
  }

  return (
    <details data-testid="legacy-decision-controller">
      <summary>Контроллер сохранённых пользовательских записей</summary>
      <fieldset disabled={!model.available}>
        <label>
          Текст решения
          <textarea value={model.decision} onChange={(event) => model.setDecision(event.target.value)} />
        </label>
        <details>
          <summary>Основания решения</summary>
          {model.snapshot.sources.map((source) => (
            <label key={source.findingId}>
              <input
                type="checkbox"
                checked={model.selectedIds.includes(source.findingId)}
                disabled={!model.selectedIds.includes(source.findingId) && model.selectedIds.length >= 32}
                onChange={(event) =>
                  model.setSelectedIds((ids) =>
                    event.target.checked
                      ? [...ids, source.findingId]
                      : ids.filter((id) => id !== source.findingId),
                  )
                }
              />
              {sourceLabel(source.label)} · {source.findingId}
            </label>
          ))}
        </details>
        <button
          type="button"
          disabled={!model.available || !validChatText(model.decision)}
          onClick={() => model.mutate('decision')}
        >
          Сохранить решение
        </button>
      </fieldset>
    </details>
  );
}
