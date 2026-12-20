import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import { Button } from '../actions/Button';
import { UnsavedPreference } from './unsavedPreference';
import '../dialogs/scan-info-dialog.css';

export function PreferenceLeaveGuard({ children }: { children: ReactNode }) {
  const [failures, setFailures] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const register = useCallback(() => {
    setFailures((count) => count + 1);

    return () => setFailures((count) => count - 1);
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!failures || nextLocation.pathname === '/login') {
      return false;
    }

    return (
      currentLocation.pathname !== nextLocation.pathname ||
      new URLSearchParams(currentLocation.search).get('view') !==
        new URLSearchParams(nextLocation.search).get('view')
    );
  });
  useEffect(() => {
    if (!failures) {
      return;
    }

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }

    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [failures]);
  useEffect(() => {
    if (!failures && blocker.state === 'blocked') {
      blocker.reset();
    }
  }, [failures, blocker]);

  return (
    <UnsavedPreference.Provider value={register}>
      {children}
      {blocker.state === 'blocked' ? (
        <AlertDialog.Root
          open
          onOpenChange={(open) => {
            if (!open) {
              blocker.reset();
            }
          }}
        >
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="scan-info-overlay" />
            <AlertDialog.Content
              className="scan-info-dialog preference-leave max-w-md"
              onOpenAutoFocus={() => {
                opener.current =
                  document.activeElement instanceof HTMLElement ? document.activeElement : null;
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                const target = opener.current;
                opener.current = null;

                if (target?.isConnected && document.activeElement === document.body) {
                  target.focus();
                }
              }}
            >
              <div className="scan-info-dialog__body grid gap-4">
                <AlertDialog.Title className="scan-info-dialog__title">
                  Уйти без сохранения?
                </AlertDialog.Title>
                <AlertDialog.Description>
                  Браузер не сохранил изменения. После обновления страницы они пропадут.
                </AlertDialog.Description>
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                  <AlertDialog.Cancel asChild>
                    <Button type="button">Остаться</Button>
                  </AlertDialog.Cancel>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      opener.current = null;
                      blocker.proceed();
                    }}
                  >
                    Уйти без сохранения
                  </Button>
                </div>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ) : null}
    </UnsavedPreference.Provider>
  );
}
