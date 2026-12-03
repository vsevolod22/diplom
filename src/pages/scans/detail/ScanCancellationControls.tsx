import * as AlertDialog from '@radix-ui/react-alert-dialog';

import { isTerminalScanState } from '@/features/scan-status/state';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Button } from '@/shared/ui/actions/Button';

type ScanCancellationControlsProps = {
  canCancel: boolean;
  state: ScanStatus['state'];
  staleSnapshot: boolean;
  pending: boolean;
  failed: boolean;
  error: unknown;
  statusFetching: boolean;
  onCancel: () => void;
  onCheckStatus: () => void;
};

export function ScanCancellationControls({
  canCancel,
  state,
  staleSnapshot,
  pending,
  failed,
  error,
  statusFetching,
  onCancel,
  onCheckStatus,
}: ScanCancellationControlsProps) {
  const terminal = isTerminalScanState(state);

  return (
    <>
      {canCancel ? (
        <AlertDialog.Root>
          <AlertDialog.Trigger asChild>
            <Button variant="secondary" type="button" disabled={staleSnapshot || pending}>
              {pending ? 'Отменяем…' : 'Отменить скан'}
            </Button>
          </AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="scan-info-overlay" />
            <AlertDialog.Content className="scan-info-dialog scan-cancel-dialog">
              <AlertDialog.Title className="text-xl font-semibold">Отменить скан?</AlertDialog.Title>
              <AlertDialog.Description className="text-sm leading-relaxed">
                Сохранённые результаты завершённых проверок останутся доступны. Остальные проверки
                прервутся после подтверждения сервером.
              </AlertDialog.Description>
              <div className="flex flex-wrap justify-end gap-3">
                <AlertDialog.Cancel asChild>
                  <Button variant="secondary" type="button">
                    Продолжить сканирование
                  </Button>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild>
                  <Button
                    type="button"
                    disabled={staleSnapshot || pending}
                    onClick={() => {
                      if (!staleSnapshot && !pending) onCancel();
                    }}
                  >
                    Подтвердить отмену
                  </Button>
                </AlertDialog.Action>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ) : null}
      {failed && !['cancelling', 'cancelled'].includes(state) ? (
        <Alert role="alert" tone="warning">
          <p>
            {terminal
              ? `Сервер подтвердил итог: ${stateLabels[state]}. Отмена не подтверждена.`
              : error instanceof ScanAccessError
                ? error.status === 401
                  ? 'Сессия недействительна. Для проверки результата отмены войдите заново.'
                  : 'Нет разрешения проверить отмену этого скана.'
                : error instanceof ScanHttpError && [400, 409].includes(error.status)
                  ? 'Сервер отклонил запрос отмены. Обновите статус скана.'
                  : 'Не удалось подтвердить отмену: результат запроса неизвестен. Проверьте статус перед повторной отменой.'}
          </p>
          {!terminal && !(error instanceof ScanAccessError) ? (
            <Button type="button" variant="secondary" disabled={statusFetching} onClick={onCheckStatus}>
              {statusFetching ? 'Получаем статус…' : 'Проверить статус отмены'}
            </Button>
          ) : null}
        </Alert>
      ) : null}
    </>
  );
}
