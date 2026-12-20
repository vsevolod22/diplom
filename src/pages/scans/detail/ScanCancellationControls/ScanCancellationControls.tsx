import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useLayoutEffect, useRef, type Ref, type RefObject } from 'react';

import { Button } from '@/shared/ui/actions/Button';

type ScanCancellationControlsProps = {
  canCancel: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
  fallbackRef: RefObject<HTMLHeadingElement | null>;
  source?: 'github' | 'docker';
  staleSnapshot: boolean;
  pending: boolean;
  onCancel: () => void;
};

export function ScanCancellationControls({
  canCancel,
  triggerRef,
  fallbackRef,
  source = 'docker',
  staleSnapshot,
  pending,
  onCancel,
}: ScanCancellationControlsProps) {
  const resume = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const github = source === 'github';
  const label = github ? 'Отменить проверку' : 'Отменить скан';
  const unavailable = staleSnapshot || pending;
  useLayoutEffect(() => {
    if (unavailable && confirm.current === document.activeElement) {
      resume.current?.focus();
    }
  }, [unavailable]);

  if (!canCancel) {
    return null;
  }

  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>
        <Button
          ref={triggerRef}
          variant="secondary"
          type="button"
          disabled={staleSnapshot}
          aria-disabled={pending || undefined}
          className="aria-disabled:cursor-wait aria-disabled:opacity-75"
          onClick={(event) => {
            if (unavailable) {
              event.preventDefault();
            } else {
              opener.current = event.currentTarget;
            }
          }}
        >
          {pending ? 'Отменяем…' : label}
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="scan-info-overlay" />
        <AlertDialog.Content
          className="scan-info-dialog scan-cancel-dialog"
          onCloseAutoFocus={(event) => {
            // A fast terminal response can remove the trigger before Radix restores focus.
            if (document.activeElement !== document.body || document.hidden) {
              event.preventDefault();
            } else if (!opener.current?.isConnected) {
              event.preventDefault();
              fallbackRef.current?.focus();
            }
          }}
        >
          <AlertDialog.Title className="text-xl font-semibold">{label}?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm leading-relaxed">
            {github ? 'Проверка остановится. Отчёт не сохранится.' : 'Готовые результаты сохранятся.'}
            {staleSnapshot ? ' Отмена недоступна, пока статус проверки не обновится.' : null}
          </AlertDialog.Description>
          <div className="flex flex-wrap justify-end gap-3">
            <AlertDialog.Cancel asChild>
              <Button ref={resume} variant="secondary" type="button">
                {github ? 'Продолжить проверку' : 'Продолжить сканирование'}
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button
                type="button"
                ref={confirm}
                aria-disabled={unavailable || undefined}
                tabIndex={unavailable ? -1 : undefined}
                onClick={(event) => {
                  if (unavailable) {
                    event.preventDefault();
                  } else {
                    onCancel();
                  }
                }}
              >
                Подтвердить отмену
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
