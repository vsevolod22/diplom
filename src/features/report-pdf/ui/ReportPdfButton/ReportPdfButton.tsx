import { Download } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type Ref, type RefObject } from 'react';
import { toast } from 'sonner';
import { GitHubScanHttpError } from '@/shared/api/scans/githubScanTransport';
import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { downloadBlobFile } from '@/shared/utils/downloadBlobFile';
import { createReportPdf } from '../../model/createReportPdf';
import type { ReportDocument } from '../../model/reportDocument';

type Props = {
  prepare: (signal: AbortSignal) => ReportDocument | Promise<ReportDocument>;
  isCurrent: () => boolean;
  subscribe?: (onChange: () => void) => () => void;
  confirm?: (signal: AbortSignal) => Promise<void>;
  onError?: (error: unknown) => void;
  buttonRef?: Ref<HTMLButtonElement>;
  requestRef?: RefObject<AbortController | null>;
};

// Sonner merges updates with the previous toast, even after it was dismissed.
const pdfToast = { id: 'report-pdf-export', description: undefined };

export function ReportPdfButton({
  prepare,
  isCurrent,
  subscribe,
  confirm,
  onError,
  buttonRef,
  requestRef,
}: Props) {
  const localRequest = useRef<AbortController | null>(null);
  const request = requestRef ?? localRequest;
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const statusId = useId();
  useLayoutEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [request],
  );

  async function download() {
    if (unavailable || request.current || !isCurrent()) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const isAllowed = () => !controller.signal.aborted && isCurrent();
    const timeout = setTimeout(() => {
      if (isAllowed()) {
        toast.error('Не удалось подготовить PDF за 45 секунд. Повторите попытку.', pdfToast);
      }

      controller.abort();
    }, 45_000);
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = subscribe?.(() => {
        if (!isCurrent()) {
          controller.abort();
        }
      });
      const report = await prepare(controller.signal);
      controller.signal.throwIfAborted();

      if (!isAllowed()) {
        return;
      }

      const blob = await createReportPdf(report, controller.signal);
      controller.signal.throwIfAborted();

      if (!isAllowed()) {
        return;
      }

      // Recheck the saved record after rendering; local work may outlast server access.
      if (confirm) {
        await confirm(controller.signal);
      }

      controller.signal.throwIfAborted();

      if (!isAllowed()) {
        return;
      }

      downloadBlobFile(report.filename, blob);

      if (isAllowed()) {
        if (report.omittedSections?.length) {
          toast.warning('Браузеру передан неполный PDF', {
            ...pdfToast,
            description: `Пропущены находки: ${report.omittedSections.map((name) => `«${name}»`).join(', ')}.`,
          });
        } else {
          toast.success('PDF передан браузеру', {
            ...pdfToast,
            description: `Проверьте загрузки: ${report.filename}`,
          });
        }
      }
    } catch (error) {
      if (isAllowed()) {
        const accessLost =
          error instanceof ScanNotFoundError ||
          error instanceof ScanAccessError ||
          (error instanceof GitHubScanHttpError && [401, 403, 404].includes(error.status));

        if (accessLost) {
          setUnavailable(true);
          toast.error('Отчёт больше недоступен. Не удалось скачать PDF.', pdfToast);
        }

        onError?.(error);

        if (!accessLost && isAllowed()) {
          toast.error('Не удалось скачать PDF. Повторите попытку.', pdfToast);
        }
      }
    } finally {
      clearTimeout(timeout);
      unsubscribe?.();
      controller.abort();

      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div>
      <GuardedButton
        ref={buttonRef}
        className="min-h-11 gap-2 aria-disabled:opacity-70"
        data-report-export="pdf"
        aria-describedby={unavailable ? statusId : undefined}
        aria-disabled={busy || unavailable || !isCurrent() || undefined}
        aria-busy={busy || undefined}
        onClick={() => void download()}
      >
        <Download size={17} aria-hidden="true" />
        {busy ? 'Готовим PDF…' : 'Скачать PDF'}
        <span role="status" className="sr-only">
          {busy ? 'Готовим PDF…' : ''}
        </span>
      </GuardedButton>
      {unavailable ? (
        <span className="sr-only" id={statusId}>
          Отчёт больше недоступен.
        </span>
      ) : null}
    </div>
  );
}
