import { NOTE_LIMIT } from '../pairNoteState';
import type { usePairNote } from '../usePairNote';

export function PairNoteField({
  id,
  editor,
  draft,
  edit,
  shownError,
  length,
  conflict,
}: ReturnType<typeof usePairNote>['field']) {
  const describedBy = [`${id}-security`, `${id}-scope`];

  if (length !== null) {
    describedBy.push(`${id}-length`);
  }

  if (shownError) {
    describedBy.push(`${id}-error`);
  }

  return (
    <>
      {conflict ? <p role="alert">{conflict.message}</p> : null}
      <div className="scan-pair-note__versions">
        <div className="scan-pair-note__version">
          {conflict ? <strong>Моя версия</strong> : null}
          <textarea
            id={id}
            ref={editor}
            placeholder="Что изменилось и что проверить перед выпуском?"
            rows={3}
            autoComplete="off"
            value={draft}
            aria-invalid={shownError ? true : undefined}
            aria-describedby={describedBy.join(' ')}
            onChange={(event) => edit(event.target.value)}
          />
          {shownError ? (
            <p className="scan-pair-note__error" id={`${id}-error`} role="alert">
              {shownError}
            </p>
          ) : null}
          <div className="scan-pair-note__meta">
            <span id={`${id}-security`}>Не записывайте секреты.</span>
            {length !== null ? (
              <span id={`${id}-length`}>
                {length} / {NOTE_LIMIT} знаков
              </span>
            ) : null}
          </div>
        </div>
        {conflict && conflict.remoteText !== null ? (
          <div className="scan-pair-note__version">
            <strong>Из другой вкладки</strong>
            <p className="scan-pair-note__remote">{conflict.remoteText}</p>
          </div>
        ) : null}
      </div>
    </>
  );
}
