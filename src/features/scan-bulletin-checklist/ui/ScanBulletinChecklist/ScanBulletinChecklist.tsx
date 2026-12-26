import { useId, useState } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import { bulletinStorageKey, type BulletinDraft } from '../../scanBulletinChecklistModel';
import { useBulletinSheet, type BulletinSessionProps } from '../../model/useBulletinSheet';
import { BulletinConflictDialog } from '../BulletinConflictDialog/BulletinConflictDialog';
import { BulletinDraftPanel } from '../BulletinDraftPanel/BulletinDraftPanel';
import { BulletinSheetPanel } from '../BulletinSheetPanel/BulletinSheetPanel';
import { StorageAction } from '../StorageAction/StorageAction';
import './scan-bulletin-checklist.css';

type Props = Omit<BulletinSessionProps, 'storageKey'> & { owner: string };

function BulletinSession(props: BulletinSessionProps) {
  const id = useId();
  const [postponed, setPostponed] = useState<BulletinDraft | null>(null);
  const {
    heading,
    incoming,
    preview,
    sheet,
    dirty,
    revision,
    verification,
    editTarget,
    problem,
    conflict,
    closeConflict,
    reload,
    saveAssignments,
    importDraft,
    remove,
  } = useBulletinSheet(props);

  if (!sheet && !incoming && !problem) {
    return null;
  }

  return (
    <section className="scan-bulletin" aria-labelledby={`${id}-heading`}>
      <header className="scan-bulletin__heading">
        <h2 id={`${id}-heading`} ref={heading} tabIndex={-1}>
          Лист перепроверки пакета
        </h2>
        {sheet || problem ? (
          <StorageAction
            label="Удалить лист"
            question="Удалить лист?"
            description="Запрос и все назначения будут удалены. Сохранённые отчёты не изменятся."
            confirm="Подтвердить удаление"
            onConfirm={() => void remove()}
            fallback={heading}
            variant="ghost"
          />
        ) : null}
      </header>
      {conflict ? (
        <BulletinConflictDialog
          conflict={conflict}
          sheet={sheet}
          dirty={dirty}
          onClose={closeConflict}
          onReload={reload}
          onOverwrite={() => void saveAssignments(conflict.latest)}
        />
      ) : null}
      {incoming && postponed === incoming ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setPostponed(null);
            heading.current?.focus();
          }}
        >
          Открыть черновик: {incoming.query.name} {incoming.query.version}
        </Button>
      ) : incoming ? (
        <BulletinDraftPanel
          id={id}
          heading={heading}
          preview={preview}
          replacing={Boolean(sheet)}
          demo={props.demo}
          onImport={importDraft}
          onPostpone={() => setPostponed(incoming)}
        />
      ) : null}
      {sheet ? (
        <BulletinSheetPanel
          id={id}
          heading={heading}
          sheet={sheet}
          revision={revision}
          dirty={dirty}
          demo={props.demo}
          verification={verification}
          onTarget={editTarget}
          onSave={() => saveAssignments()}
        />
      ) : null}
      {problem ? (
        <p className="scan-bulletin__error" role="alert">
          {problem}
        </p>
      ) : null}
      {dirty ? (
        <p className="scan-bulletin__hint" role="status">
          Есть несохранённые назначения.
        </p>
      ) : null}
    </section>
  );
}

export function ScanBulletinChecklist({ owner, scope, demo, draft, ...props }: Props) {
  const key = JSON.stringify([owner, demo, scope]);
  const [delivery, setDelivery] = useState({ key, draft, accepted: true });

  if (delivery.key !== key || delivery.draft !== draft) {
    // Do not carry an unconsumed draft across a session change while the parent resets its props.
    setDelivery({ key, draft, accepted: delivery.draft !== draft });
  }

  if (!owner.trim()) {
    return null;
  }

  return (
    <BulletinSession
      key={key}
      {...props}
      scope={scope}
      demo={demo}
      storageKey={demo ? null : bulletinStorageKey(owner)}
      draft={delivery.key === key && delivery.accepted ? draft : null}
    />
  );
}
