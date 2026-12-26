import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import type { ScanImageDiscoveryProps } from '../../../model/viewTypes';
import type { DiscoveryActionState } from '../discoveryState';
import type { useDiscoveryActionFocus } from '../useDiscoveryActionFocus';

type DiscoveryActionsProps = Pick<ScanImageDiscoveryProps, 'onMore' | 'onRestart' | 'nextCursor'> &
  ReturnType<typeof useDiscoveryActionFocus> & {
    actions: DiscoveryActionState;
    onOpenManual?: () => void;
    onOpen: () => void;
  };

export function DiscoveryActions({
  status,
  moreRef,
  restartRef,
  actions,
  onOpenManual,
  onMore,
  onRestart,
  nextCursor,
  onOpen,
}: DiscoveryActionsProps) {
  const { showRestart, showManualLink, warning, message, disabled, loading } = actions;

  return (
    <>
      <p
        ref={status}
        className="sid__status"
        role="status"
        tabIndex={-1}
        aria-label="Состояние поиска Docker Hub"
        data-tone={warning ? 'warn' : undefined}
      >
        {message}
      </p>

      {nextCursor || showRestart || showManualLink ? (
        <div className="sid__actions">
          {showManualLink && onOpenManual ? (
            <button type="button" className="sid__action" onClick={onOpenManual}>
              Открыть ручной ввод
            </button>
          ) : null}
          {nextCursor ? (
            <GuardedButton
              ref={moreRef}
              disabled={disabled}
              aria-disabled={loading || undefined}
              className="sid__action"
              onClick={() => {
                onOpen();
                onMore();
              }}
            >
              Показать ещё
            </GuardedButton>
          ) : null}
          {showRestart ? (
            <GuardedButton
              ref={restartRef}
              disabled={disabled}
              aria-disabled={loading || undefined}
              className="sid__action"
              onClick={() => {
                onOpen();
                onRestart();
              }}
            >
              Начать новый поиск
            </GuardedButton>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
