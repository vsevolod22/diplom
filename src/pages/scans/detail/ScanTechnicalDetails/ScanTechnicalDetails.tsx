import type { ReactNode } from 'react';

import { stateLabels } from '@/features/scans/scanStateLabels';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';

export function ScanTechnicalDetails({
  status,
  scanId,
  terminalProgress,
  cancellation,
}: {
  status: ScanStatus;
  scanId: string;
  terminalProgress: ReactNode;
  cancellation: ReactNode;
}) {
  return (
    <div className="scan-a1__state">
      <div className="scan-a1__state-main">
        {terminalProgress}
        <ScanInfoDialog presentation="sheet" title="Данные проверки" description="Цель и статус проверки.">
          <dl className="scan-a1__facts">
            <div>
              <dt>Указанная цель</dt>
              <dd>{status.imageReference || 'Ещё не подтверждено'}</dd>
            </div>
            <div>
              <dt>Закреплённая цель</dt>
              <dd>
                {status.digest && status.platform
                  ? `${status.digest} · ${status.platform}`
                  : 'Ещё не подтверждено'}
              </dd>
            </div>
            <div>
              <dt>Статус</dt>
              <dd>{stateLabels[status.state]}</dd>
            </div>
            <div>
              <dt>Этап</dt>
              <dd>{status.stage || 'Не указан'}</dd>
            </div>
            <div>
              <dt>ID сканирования</dt>
              <dd>{scanId}</dd>
            </div>
          </dl>
        </ScanInfoDialog>
      </div>
      <div className="scan-a1__state-aside">{cancellation}</div>
    </div>
  );
}
