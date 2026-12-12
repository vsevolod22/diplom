import { Download } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { toast } from 'sonner';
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
};

export function ReportPdfButton({ prepare, isCurrent, subscribe, confirm, onError, buttonRef }: Props) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function download() {
    if (request.current || !isCurrent()) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const isAllowed = () => !controller.signal.aborted && isCurrent();
    const timeout = setTimeout(() => {
      if (isAllowed()) {
        toast.error('Не удалось подготовить PDF за 45 секунд. Повторите попытку.', { id: 'report-pdf-export' });
      }
      controller.abort();
    }, 45_000);
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = subscribe?.(() => {
        if (!isCurrent()) controller.abort();
      });
      const report = await prepare(controller.signal);
      controller.signal.throwIfAborted();
      if (!isAllowed()) return;
      const blob = await createReportPdf(report, controller.signal);
      controller.signal.throwIfAborted();
      if (!isAllowed()) return;
      // Recheck the saved record after rendering; local work may outlast server access.
      if (confirm) await confirm(controller.signal);
      controller.signal.throwIfAborted();
      if (isAllowed()) downloadBlobFile(report.filename, blob);
    } catch (error) {
      if (isAllowed()) {
        onError?.(error);
        if (isAllowed()) toast.error('Не удалось скачать PDF. Повторите попытку.', { id: 'report-pdf-export' });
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
    <GuardedButton
      ref={buttonRef}
      className="min-h-11 aria-disabled:opacity-70"
      aria-disabled={busy || !isCurrent() || undefined}
      aria-busy={busy || undefined}
      onClick={() => void download()}
    >
      <Download size={17} aria-hidden="true" />
      {busy ? 'Готовим PDF…' : 'Скачать PDF'}
      <span role="status" className="sr-only">{busy ? 'Готовим PDF…' : ''}</span>
    </GuardedButton>
  );
}
