import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { pinnedTarget } from '@/features/saved-report';
import type { CheckedSbom } from '@/features/saved-report';
import { useVulnerabilityReportConfirmation, vulnerabilityReportAccessLost } from '@/features/saved-report';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/actions/Button';
import { collectSbomExport, downloadSbom } from '../../model/sbomExport';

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
    transport: ScanTransport;
    state: 'pending' | 'denied';
  } | null>(null);
  useLayoutEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [confirmation, transport],
  );

  const coverage = status.perCheck?.sbom;

  if (
    !pinnedTarget(status) ||
    coverage?.outcome !== 'checked' ||
    !coverage.checkedAt ||
    !coverage.scannerVersion ||
    coverage.componentCount == null
  ) {
    return null;
  }

  const state =
    feedback && feedback.proof === confirmation && feedback.transport === transport ? feedback.state : null;
  const unavailable = !confirmation || confirmation === 'denied' || state === 'pending' || state === 'denied';

  async function start() {
    const proof = read();

    if (unavailable || !proof || proof === 'denied' || proof !== confirmation || request.current) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    const unsubscribe = subscribe(() => {
      if (read() !== proof) {
        controller.abort();
      }
    });
    controller.signal.addEventListener('abort', unsubscribe, { once: true });
    // Validate the page the user started from. Moving a cursor in the same
    // confirmed report does not change the inventory or cancel its full read.
    const context = { proof, transport };
    setFeedback({ ...context, state: 'pending' });
    try {
      const inventory = await collectSbomExport(transport, status, page, controller.signal);

      if (controller.signal.aborted || read() !== proof) {
        return;
      }

      downloadSbom(inventory);
      setFeedback(null);
    } catch (error) {
      if (!controller.signal.aborted && read() === proof) {
        const denied = vulnerabilityReportAccessLost(error);
        setFeedback(denied ? { ...context, state: 'denied' } : null);
        toast.error(denied ? 'Отчёт недоступен. Откройте его заново.' : 'Не удалось скачать SBOM.', {
          id: 'scan-sbom-export',
        });
      }
    } finally {
      controller.signal.removeEventListener('abort', unsubscribe);
      unsubscribe();

      if (request.current === controller) {
        request.current = null;
      }
    }
  }

  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        data-report-export="sbom"
        aria-disabled={unavailable || undefined}
        onClick={() => void start()}
      >
        {state === 'pending' ? 'Готовим SBOM…' : 'Скачать полный SBOM (JSON)'}
      </Button>
    </div>
  );
}
