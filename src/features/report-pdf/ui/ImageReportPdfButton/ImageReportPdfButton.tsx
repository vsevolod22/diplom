import { useVulnerabilityReportConfirmation } from '@/features/saved-report';
import type { Ref, RefObject } from 'react';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { prepareImageReport } from '../../model/imageReportDocument';
import { ReportPdfButton } from '../ReportPdfButton/ReportPdfButton';

export function ImageReportPdfButton({
  status,
  transport,
  demo,
  scope,
  onAccessLost,
  buttonRef,
  requestRef,
}: {
  status: ScanStatus;
  transport: ScanTransport;
  demo: boolean;
  scope: readonly (string | number)[];
  onAccessLost: (error: ScanAccessError) => void;
  buttonRef?: Ref<HTMLButtonElement>;
  requestRef?: RefObject<AbortController | null>;
}) {
  const { confirmation, read, subscribe } = useVulnerabilityReportConfirmation({ status, scope, demo });

  return (
    <ReportPdfButton
      key={JSON.stringify([scope, status.scanId])}
      buttonRef={buttonRef}
      requestRef={requestRef}
      prepare={(signal) => prepareImageReport(status, transport, demo, signal)}
      isCurrent={() => !!confirmation && confirmation !== 'denied' && confirmation === read()}
      subscribe={subscribe}
      confirm={
        demo
          ? undefined
          : async (signal) => {
              const fresh = await transport.get(status.scanId, signal);

              if (JSON.stringify(fresh) !== JSON.stringify(status)) {
                throw new Error('The saved scan changed');
              }
            }
      }
      onError={(error) => {
        if (error instanceof ScanAccessError) {
          onAccessLost(error);
        }
      }}
    />
  );
}
