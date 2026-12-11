import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';

export function AccountSessionPending({ paused }: { paused: boolean }) {
  return (
    <section aria-label="Проверка входа">
      <InlineStatus className="demo-auth__pending-status">
        <span className="demo-auth__pending-indicator" aria-hidden="true" />
        {paused ? 'Ждём подключения…' : 'Проверяем вход…'}
      </InlineStatus>
    </section>
  );
}
