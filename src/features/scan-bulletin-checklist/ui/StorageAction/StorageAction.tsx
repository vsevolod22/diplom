import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { Save, Trash2 } from 'lucide-react';
import { useRef, type RefObject } from 'react';
import { Button } from '@/shared/ui/actions/Button';

export function StorageAction({
  label,
  question,
  description,
  confirm,
  onConfirm,
  fallback,
  variant = 'secondary',
}: {
  label: string;
  question: string;
  description: string;
  confirm: string;
  onConfirm: () => void;
  fallback: RefObject<HTMLHeadingElement | null>;
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger ref={trigger} asChild>
        <Button
          variant={variant}
          type="button"
          className={variant === 'ghost' ? 'scan-bulletin__remove' : undefined}
          aria-label={variant === 'ghost' ? label : undefined}
          title={variant === 'ghost' ? label : undefined}
        >
          {variant === 'ghost' ? (
            <Trash2 size={17} aria-hidden="true" />
          ) : (
            <>
              <Save size={16} aria-hidden="true" />
              {label}
            </>
          )}
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="scan-info-overlay" />
        <AlertDialog.Content
          className="scan-info-dialog scan-bulletin-dialog"
          onCloseAutoFocus={(event) => {
            if (!trigger.current?.isConnected && document.activeElement === document.body) {
              event.preventDefault();
              fallback.current?.focus();
            }
          }}
        >
          <AlertDialog.Title className="scan-info-dialog__title">{question}</AlertDialog.Title>
          <AlertDialog.Description>{description}</AlertDialog.Description>
          <div className="scan-bulletin__actions">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="secondary">
                Отмена
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button type="button" onClick={onConfirm}>
                {confirm}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
