import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { Button } from '@/shared/ui/actions/Button';
import type { Conflict } from '../../bulletinStorage';
import type { BulletinSheet, BulletinTarget } from '../../scanBulletinChecklistModel';

function assignmentLabel(target?: BulletinTarget | null) {
  if (!target) {
    return 'нет назначения';
  }

  return `${target.image.split('@')[1]}${target.scanId ? ` · проверка ${target.scanId}` : ' · вручную'}`;
}

type Props = {
  conflict: Conflict;
  sheet: BulletinSheet | null;
  dirty: boolean;
  onClose: () => void;
  onReload: () => void;
  onOverwrite: () => void;
};

export function BulletinConflictDialog({ conflict, sheet, dirty, onClose, onReload, onOverwrite }: Props) {
  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="scan-info-overlay" />
        <AlertDialog.Content className="scan-info-dialog scan-bulletin-dialog">
          <AlertDialog.Title className="scan-info-dialog__title">
            Лист изменён в другой вкладке
          </AlertDialog.Title>
          <AlertDialog.Description>
            {conflict.latest.sheet
              ? `Сейчас сохранён ${conflict.latest.sheet.query.name} ${conflict.latest.sheet.query.version}.`
              : (conflict.latest.problem ?? 'Лист уже удалён.')}
            {conflict.rows.length ? ` Конфликт назначений в строках: ${conflict.rows.join(', ')}.` : null}
            {dirty ? ' При загрузке сохранённой версии ваши правки будут потеряны.' : null}
          </AlertDialog.Description>
          {conflict.rows.map((number) => (
            <div key={number}>
              <strong>Строка {number}</strong>
              <p>
                Сохранено: <code>{assignmentLabel(conflict.latest.sheet?.rows[number - 1].target)}</code>
              </p>
              <p>
                Ваш выбор: <code>{assignmentLabel(sheet?.rows[number - 1].target)}</code>
              </p>
            </div>
          ))}
          <div className="scan-bulletin__actions">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="secondary">
                Отмена
              </Button>
            </AlertDialog.Cancel>
            <Button type="button" onClick={onReload}>
              Загрузить сохранённую версию
            </Button>
            {conflict.rows.length ? (
              <Button type="button" variant="secondary" onClick={onOverwrite}>
                Сохранить мои назначения
              </Button>
            ) : null}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
