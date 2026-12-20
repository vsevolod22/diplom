import type { ReportDocument } from './reportDocument';

export function createReportPdf(report: ReportDocument, signal: AbortSignal) {
  signal.throwIfAborted();

  return new Promise<Blob>((resolve, reject) => {
    const worker = new Worker(new URL('./renderReportPdf.worker.ts', import.meta.url), { type: 'module' });
    const release = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      release();
      reject(signal.reason);
    };
    const failed = () => {
      release();
      reject(new Error('PDF generation failed'));
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<Blob | null>) => {
      if (!data) {
        return failed();
      }

      release();
      resolve(data);
    };
    worker.onerror = failed;
    worker.onmessageerror = failed;
    try {
      worker.postMessage(report);
    } catch (error) {
      release();
      reject(error);
    }
  });
}
