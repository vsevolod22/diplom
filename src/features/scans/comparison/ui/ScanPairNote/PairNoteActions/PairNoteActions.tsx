import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { Save, Trash2 } from 'lucide-react';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Button } from '@/shared/ui/actions/Button';
import type { usePairNote } from '../usePairNote';

export function PairNoteActions({
  canDelete,
  canSave,
  conflict,
  save,
  remove,
  deletionOpen,
  onDeletionOpenChange,
  deletingBoth,
}: ReturnType<typeof usePairNote>['actions']) {
  return (
    <>
      {!conflict ? (
        <div className="scan-compare__actions">
          <GuardedButton
            variant="primary"
            className="workbench-v2__primary"
            aria-disabled={!canSave}
            onClick={save}
          >
            <Save size={16} aria-hidden="true" /> Сохранить заметку
          </GuardedButton>
          <AlertDialog.Root open={deletionOpen} onOpenChange={onDeletionOpenChange}>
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
                    {deletingBoth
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
                      <Button type="button" variant="account-danger" onClick={remove}>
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
      {conflict ? (
        <div className="scan-compare__actions">
          <GuardedButton variant="primary" aria-disabled={!canSave} onClick={conflict.overwrite}>
            Оставить мою
          </GuardedButton>
          <GuardedButton variant="secondary" onClick={conflict.acceptRemote}>
            {conflict.acceptLabel}
          </GuardedButton>
        </div>
      ) : null}
    </>
  );
}
