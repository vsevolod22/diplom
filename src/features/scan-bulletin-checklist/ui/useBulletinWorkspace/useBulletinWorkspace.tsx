import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useState } from 'react';
import { useHistoryVisitState } from '@/features/scan-history';
import { Button } from '@/shared/ui/actions/Button';
import type { BulletinDraft, BulletinEdits } from '../../scanBulletinChecklistModel';

// Edits carry the original sheet for comparison with storage at save time.
export function useBulletinWorkspace(scope: readonly unknown[]) {
  const [draft, setDraft] = useHistoryVisitState<BulletinDraft | null>(scope, 'bulletin-draft', null);
  const [edits, setEdits] = useHistoryVisitState<BulletinEdits | null>(scope, 'bulletin-edits', null);
  const [replacement, setReplacement] = useState<BulletinDraft | null>(null);

  function offer(next: BulletinDraft) {
    if (draft && JSON.stringify(next) !== JSON.stringify(draft)) {
      setReplacement(next);
    } else {
      setDraft(next);
    }
  }

  return {
    offer,
    editor: { draft, edits, onEditsChange: setEdits, onImported: () => setDraft(null) },
    confirmation:
      replacement && draft ? (
        <AlertDialog.Root
          open
          onOpenChange={(open) => {
            if (!open) {
              setReplacement(null);
            }
          }}
        >
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="scan-info-overlay" />
            <AlertDialog.Content className="scan-info-dialog scan-bulletin-dialog">
              <AlertDialog.Title className="scan-info-dialog__title">Заменить черновик?</AlertDialog.Title>
              <AlertDialog.Description>
                Черновик {draft.query.ecosystem} / {draft.query.name} / {draft.query.version} и его список
                образов будут удалены. Новый запрос: {replacement.query.ecosystem} / {replacement.query.name}{' '}
                / {replacement.query.version}.
              </AlertDialog.Description>
              <div className="scan-bulletin__actions">
                <AlertDialog.Cancel asChild>
                  <Button type="button" variant="secondary">
                    Отмена
                  </Button>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild>
                  <Button type="button" onClick={() => setDraft(replacement)}>
                    Заменить черновик
                  </Button>
                </AlertDialog.Action>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ) : null,
  };
}
