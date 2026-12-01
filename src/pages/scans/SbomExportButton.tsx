import { useLayoutEffect, useRef, useState } from 'react';
import { pinnedTarget } from '@/features/scans/saved-report/model/savedTarget';
import type { CheckedSbom } from '@/features/scans/saved-report/model/types';
import {
  useVulnerabilityReportConfirmation,
  vulnerabilityReportAccessLost,
} from '@/features/scans/saved-report/model/useVulnerabilityReportConfirmation';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/scan-primitives';
import { collectSbomExport, downloadSbom } from './sbomExport';

type Props = {
  status: ScanStatus;
  transport: ScanTransport;
  scope: readonly (string | number)[];
  page: CheckedSbom;
};

export function SbomExportButton({ status, transport, scope, page }: Props) {
  const { confirmation, read, subscribe } = useVulnerabilityReportConfirmation({
    status,
    scope,
    demo: false,
  });
  const request = useRef<AbortController | null>(null);
  const [feedback, setFeedback] = useState<{
    proof: typeof confirmation;
    page: CheckedSbom;
    transport: ScanTransport;
    state: 'pending' | 'done' | 'error' | 'denied';
  } | null>(null);
  useLayoutEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [confirmation, page, transport],
  );

  const coverage = status.perCheck?.sbom;
  if (
    !pinnedTarget(status) ||
    coverage?.outcome !== 'checked' ||
    !coverage.checkedAt ||
    !coverage.scannerVersion ||
    coverage.componentCount == null
  )
    return null;
  const state =
    feedback && feedback.proof === confirmation && feedback.page === page && feedback.transport === transport
      ? feedback.state
      : null;
  const unavailable = !confirmation || confirmation === 'denied' || state === 'pending' || state === 'denied';

  async function start() {
    const proof = read();
    if (unavailable || !proof || proof === 'denied' || proof !== confirmation || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const unsubscribe = subscribe(() => {
      if (read() !== proof) controller.abort();
    });
    controller.signal.addEventListener('abort', unsubscribe, { once: true });
    const context = { proof, page, transport };
    setFeedback({ ...context, state: 'pending' });
    try {
      const inventory = await collectSbomExport(transport, status, page, controller.signal);
      if (controller.signal.aborted || read() !== proof) return;
      downloadSbom(inventory);
      setFeedback({ ...context, state: 'done' });
    } catch (error) {
      if (!controller.signal.aborted && read() === proof) {
        setFeedback({ ...context, state: vulnerabilityReportAccessLost(error) ? 'denied' : 'error' });
      }
    } finally {
      controller.signal.removeEventListener('abort', unsubscribe);
      unsubscribe();
      if (request.current === controller) request.current = null;
    }
  }

  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        aria-disabled={unavailable || undefined}
        onClick={() => void start()}
      >
        Скачать полный SBOM (JSON)
      </Button>
      <p role="status">
        {confirmation === 'denied' || state === 'denied'
          ? 'Отчёт недоступен. Проверьте доступ и откройте его заново.'
          : !confirmation
            ? 'Для скачивания нужен подтверждённый отчёт.'
            : state === 'pending'
              ? 'Собираем все страницы инвентаря…'
              : state === 'error'
                ? 'Не удалось скачать полный инвентарь. Повторите скачивание.'
                : state === 'done'
                  ? 'Полный инвентарь передан браузеру для скачивания.'
                  : 'Файл содержит все пакеты этой проверки независимо от выбранных фильтров.'}
      </p>
    </div>
  );
}
