import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { NotebookPen, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Button } from '@/shared/ui/actions/Button';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import '../../styles/scan-comparison.css';
import './scan-pair-note.css';
import {
  NOTE_LIMIT,
  NOTE_VERSION,
  applyRemote,
  emptyNote,
  fromRemote,
  inspectDraft,
  parseRemote,
  restoreNote,
  type NoteState,
  type RemoteNote,
} from './pairNoteState';

function conflictMessage(conflict: RemoteNote) {
  if (conflict.kind === 'deleted') {
    return 'Заметка удалена в другой вкладке. Выберите, что делать с вашим текстом.';
  }

  if (conflict.kind === 'unreadable') {
    return 'В другой вкладке заметка записана в нераспознанном формате. Выберите, что делать с вашим текстом.';
  }

  return 'Заметка изменена в другой вкладке. Выберите, какую версию оставить.';
}

function acceptLabel(conflict: RemoteNote) {
  if (conflict.kind === 'deleted') {
    return 'Принять удаление';
  }

  if (conflict.kind === 'unreadable') {
    return 'Принять повреждённую запись';
  }

  return 'Взять из другой вкладки';
}

function PairNoteEditor({
  storageKey,
  cached,
  remember,
}: {
  storageKey?: string;
  cached?: NoteState | null;
  remember?: (draft: NoteState | null) => void;
}) {
  const [note, setNote] = useState(() => restoreNote(storageKey, cached));
  const [deletion, setDeletion] = useState<NoteState | null>(null);
  const guard = useClickGuard();
  const id = useId();
  const editor = useRef<HTMLTextAreaElement>(null);
  const demo = storageKey === undefined;
  const { length, serialized, canSave, lengthError } = inspectDraft(note.draft);
  const canDelete = note.unreadable || Boolean(note.saved || note.draft || note.conflict);
  const dirty = note.draft !== note.saved || Boolean(note.conflict);
  const shownError = lengthError || note.error;

  useLayoutEffect(() => {
    remember?.(dirty ? note : null);
  }, [dirty, note, remember]);
  useEffect(() => {
    if (!dirty) {
      return;
    }

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }

    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (storageKey === undefined) {
      return;
    }

    function onStorage(event: StorageEvent) {
      if (event.key !== null && event.key !== storageKey) {
        return;
      }

      try {
        if (event.storageArea && event.storageArea !== window.localStorage) {
          return;
        }

        const raw = window.localStorage.getItem(storageKey!);
        setNote((current) => applyRemote(current, raw));
      } catch {
        return;
      }
    }

    window.addEventListener('storage', onStorage);

    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  function persist(action: 'save' | 'delete' | 'overwrite') {
    const deleting = action === 'delete';

    if (!deleting && !canSave) {
      return;
    }

    const draft = deleting ? '' : note.draft;

    if (storageKey !== undefined) {
      try {
        // A storage event can arrive late. Only replace the version the user actually saw.
        const expected = action === 'overwrite' ? note.conflict?.raw : note.savedRaw;
        const currentRaw = window.localStorage.getItem(storageKey);

        if (currentRaw !== (expected ?? null)) {
          const remote = parseRemote(currentRaw);

          if (remote.kind === 'text' && remote.text === draft) {
            setNote(fromRemote(remote));
            toast.success('Заметка сохранена', { id: 'scan-pair-note-save' });
          } else {
            setNote({ ...note, conflict: remote, message: '' });
          }

          editor.current?.focus();

          return;
        }

        if (deleting) {
          window.localStorage.removeItem(storageKey);
        } else {
          window.localStorage.setItem(storageKey, serialized);
        }
      } catch {
        setNote({ ...note, message: '' });

        if (deleting) {
          toast.error('Не удалось удалить заметку.', { id: 'scan-pair-note-delete' });
        } else {
          toast.error('Не удалось сохранить заметку.', { id: 'scan-pair-note-save' });
        }

        return;
      }
    }

    if (!deleting) {
      toast.success('Заметка сохранена', { id: 'scan-pair-note-save' });
    }

    if (action === 'overwrite') {
      editor.current?.focus();
    }

    setNote({
      ...emptyNote,
      draft,
      saved: draft,
      savedRaw: deleting ? null : serialized,
      message: deleting ? 'Заметка удалена.' : '',
    });
  }

  function acceptRemote() {
    const conflict = note.conflict;

    if (!conflict) {
      return;
    }

    editor.current?.focus();
    setNote(
      fromRemote(
        conflict,
        conflict.kind === 'deleted'
          ? 'Заметка удалена в другой вкладке.'
          : 'Загружена версия из другой вкладки.',
      ),
    );
  }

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
          {dirty ? 'Черновик' : note.message}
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
      {note.conflict ? <p role="alert">{conflictMessage(note.conflict)}</p> : null}
      <div className="scan-pair-note__versions">
        <div className="scan-pair-note__version">
          {note.conflict ? <strong>Моя версия</strong> : null}
          <textarea
            id={id}
            ref={editor}
            placeholder="Что изменилось и что проверить перед выпуском?"
            rows={3}
            autoComplete="off"
            value={note.draft}
            aria-invalid={shownError ? true : undefined}
            aria-describedby={`${id}-security ${id}-scope${lengthError ? '' : ` ${id}-length`}${shownError ? ` ${id}-error` : ''}`}
            onChange={(event) => {
              const draft = event.target.value;
              setNote(
                note.conflict?.kind === 'text' && note.conflict.text === draft
                  ? fromRemote(note.conflict, 'Заметка сохранена в другой вкладке.')
                  : { ...note, draft, message: '' },
              );
            }}
          />
          {shownError ? (
            <p className="scan-pair-note__error" id={`${id}-error`} role="alert">
              {shownError}
            </p>
          ) : null}
          <div className="scan-pair-note__meta">
            <span id={`${id}-security`}>Не записывайте секреты.</span>
            {!lengthError ? (
              <span id={`${id}-length`}>
                {length} / {NOTE_LIMIT} знаков
              </span>
            ) : null}
          </div>
        </div>
        {note.conflict?.kind === 'text' ? (
          <div className="scan-pair-note__version">
            <strong>Из другой вкладки</strong>
            <p className="scan-pair-note__remote">{note.conflict.text}</p>
          </div>
        ) : null}
      </div>
      {!note.conflict ? (
        <div className="scan-compare__actions">
          <GuardedButton
            variant="primary"
            className="workbench-v2__primary"
            aria-disabled={!canSave}
            onClick={() => persist('save')}
          >
            <Save size={16} aria-hidden="true" /> Сохранить заметку
          </GuardedButton>
          <AlertDialog.Root open={deletion === note} onOpenChange={(open) => setDeletion(open ? note : null)}>
            <AlertDialog.Trigger asChild>
              <GuardedButton variant="ghost" aria-disabled={!canDelete}>
                <Trash2 size={16} aria-hidden="true" /> Удалить заметку
              </GuardedButton>
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Overlay className="scan-info-overlay" />
              <AlertDialog.Content className="scan-info-dialog max-w-md">
                <div className="scan-info-dialog__body grid gap-4">
                  <AlertDialog.Title className="scan-info-dialog__title">
                    Удалить заметку к паре?
                  </AlertDialog.Title>
                  <AlertDialog.Description>
                    {dirty && note.saved
                      ? 'Исчезнут сохранённая заметка и черновик.'
                      : 'Восстановить текст будет нельзя.'}
                  </AlertDialog.Description>
                  <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                    <AlertDialog.Cancel asChild>
                      <Button type="button" variant="secondary">
                        Отмена
                      </Button>
                    </AlertDialog.Cancel>
                    <AlertDialog.Action asChild>
                      <Button type="button" variant="account-danger" onClick={() => persist('delete')}>
                        Удалить заметку
                      </Button>
                    </AlertDialog.Action>
                  </div>
                </div>
              </AlertDialog.Content>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        </div>
      ) : null}
      {note.conflict ? (
        <div className="scan-compare__actions">
          <GuardedButton variant="primary" aria-disabled={!canSave} onClick={() => persist('overwrite')}>
            Оставить мою
          </GuardedButton>
          <GuardedButton variant="secondary" onClick={acceptRemote}>
            {acceptLabel(note.conflict)}
          </GuardedButton>
        </div>
      ) : null}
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
