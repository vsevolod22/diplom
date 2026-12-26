import { Button } from '@/shared/ui/actions/Button';
import type { usePasswordResetAvailability } from '../usePasswordResetAvailability';

export function PasswordResetAvailability({
  availability,
  busy,
}: {
  availability: ReturnType<typeof usePasswordResetAvailability>;
  busy: boolean;
}) {
  const { availabilityIssue, checkingAvailability, recheck } = availability;
  const disabled = checkingAvailability || busy;

  return (
    <div id="recovery-availability" className="demo-auth__availability">
      {availabilityIssue ? (
        <p role="status">{availabilityIssue}</p>
      ) : (
        <p role="status" className="demo-auth__hint">
          Проверяем восстановление…
        </p>
      )}
      <Button
        type="button"
        variant="account-secondary"
        className="demo-auth__availability-check"
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (!disabled) {
            void recheck();
          }
        }}
      >
        Проверить доступность
      </Button>
    </div>
  );
}
