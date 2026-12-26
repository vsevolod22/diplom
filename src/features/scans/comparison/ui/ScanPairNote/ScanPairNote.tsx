import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import { PairNoteActions } from './PairNoteActions/PairNoteActions';
import { PairNoteField } from './PairNoteField/PairNoteField';
import { NOTE_VERSION, type NoteState } from './pairNoteState';
import { usePairNote, type PairNoteSource } from './usePairNote';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import '../../styles/scan-comparison.css';
import './scan-pair-note.css';

function PairNoteEditor(source: PairNoteSource) {
  const { guard, id, dirty, message, field, actions } = usePairNote(source);
  const demo = source.storageKey === undefined;

  return (
    <section
      className="scan-compare__delta scan-pair-note"
      aria-labelledby={`${id}-title`}
      onClickCapture={guard}
    >
      <header className="scan-pair-note__heading">
        <h2 id={`${id}-title`}>
          <NotebookPen size={19} aria-hidden="true" />
          <label htmlFor={id}>Заметка к паре</label>
        </h2>
        <span role="status" className="scan-pair-note__status" data-dirty={dirty || undefined}>
          {message}
        </span>
      </header>
      <details className="scan-pair-note__help">
        <summary>Хранение заметки</summary>
        <p id={`${id}-scope`}>
          {demo
            ? 'До выхода из сравнения, смены пары или перезагрузки.'
            : 'Только в этом браузере, для вашего аккаунта и пары A → B.'}
        </p>
      </details>
      <PairNoteField {...field} />
      <PairNoteActions {...actions} />
    </section>
  );
}

// Only the active tab's session owns unsaved text. Session reset removes the entire live-scans prefix.
function SessionNote({ storageKey, scope }: { storageKey: string; scope: readonly unknown[] }) {
  const client = useQueryClient();
  const queryKey = [...scope, 'comparison-note-draft', storageKey];
  useQuery({ queryKey, queryFn: skipToken, gcTime: Infinity });
  const cached = client.getQueryData<NoteState | null>(queryKey);

  return (
    <PairNoteEditor
      storageKey={storageKey}
      cached={cached}
      remember={(draft) => {
        const entry = client.getQueryState(queryKey);

        if (entry && (draft || entry.data) && entry.data !== draft) {
          client.setQueryData(queryKey, draft);
        }
      }}
    />
  );
}

export function ScanPairNote({
  owner,
  aId,
  bId,
  demo = false,
  sessionScope,
}: {
  owner: string;
  aId: string;
  bId: string;
  demo?: boolean;
  sessionScope?: readonly unknown[];
}) {
  if (!owner.trim() || !aId.trim() || !bId.trim()) {
    return null;
  }

  const scope = JSON.stringify([owner, aId, bId]);
  const storageKey = demo ? undefined : `diplom:scan-pair-note:v${NOTE_VERSION}:${scope}`;

  if (storageKey && sessionScope) {
    return (
      <SessionNote key={JSON.stringify([sessionScope, scope])} storageKey={storageKey} scope={sessionScope} />
    );
  }

  return <PairNoteEditor key={storageKey ?? `demo:${scope}`} storageKey={storageKey} />;
}
