import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';

export function AccountSessionPending({ message }: { message: string }) {
  return (
    <section
      className="demo-auth__panel demo-auth__account-state demo-auth__pending"
      aria-label="Проверка входа"
    >
      <InlineStatus className="demo-auth__pending-status">
        <span className="demo-auth__pending-indicator" aria-hidden="true" />
        {message}
      </InlineStatus>
      <p className="demo-auth__pending-description">Данные аккаунта скрыты до успешной проверки.</p>
    </section>
  );
}
