import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
import { Button } from '@/shared/ui/actions/Button';
import '@/shared/ui/dialogs/scan-info-dialog.css';

// Evidence unmounts the report even though only the hash changes.
export function usePdfEvidenceNavigation() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const requestRef = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<{
    request: AbortController;
    link: HTMLAnchorElement;
    to: string;
  } | null>(null);

  useEffect(() => {
    if (!pending) {
      return;
    }

    const { signal } = pending.request;
    const close = () => setPending(null);

    if (signal.aborted) {
      close();
    } else {
      signal.addEventListener('abort', close);
    }

    return () => signal.removeEventListener('abort', close);
  }, [pending]);

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    const request = requestRef.current;

    if (
      !request ||
      request.signal.aborted ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }

    const link = event.target instanceof Element ? event.target.closest('a') : null;

    if (
      !link ||
      link.target ||
      link.hasAttribute('download') ||
      link.origin !== window.location.origin ||
      link.pathname !== pathname ||
      !parseScanReportEvidence(link.hash)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setPending({ request, link, to: link.pathname + link.search + link.hash });
  }

  const dialog = pending && (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          setPending(null);
        }
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="scan-info-overlay" />
        <AlertDialog.Content
          className="scan-info-dialog max-w-md"
          onCloseAutoFocus={(event) => {
            event.preventDefault();

            if (pending.link.isConnected && document.activeElement === document.body) {
              pending.link.focus();
            }
          }}
        >
          <div className="scan-info-dialog__body grid gap-4">
            <AlertDialog.Title className="scan-info-dialog__title">
              Прервать подготовку PDF?
            </AlertDialog.Title>
            <AlertDialog.Description>Если перейти сейчас, файл не скачается.</AlertDialog.Description>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <Button type="button">Дождаться PDF</Button>
              </AlertDialog.Cancel>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  if (pending.request !== requestRef.current || pending.request.signal.aborted) {
                    return;
                  }

                  pending.request.abort();
                  void navigate(pending.to);
                }}
              >
                Прервать и перейти
              </Button>
            </div>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );

  return { requestRef, onClickCapture, dialog };
}
