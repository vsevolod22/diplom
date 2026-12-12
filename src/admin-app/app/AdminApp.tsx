import { ThemeToggle } from '@/shared/ui/ThemeToggle';

export function AdminApp() {
  return (
    <main className="min-h-dvh wrap-anywhere bg-[var(--ui-bg)] px-4 py-8 text-[var(--ui-text)] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold tracking-[0.16em] text-[var(--ui-muted)] uppercase">
            Панель администратора
          </p>
          <ThemeToggle />
        </header>
        <section className="mt-4 rounded-2xl border border-[var(--ui-line)] bg-[var(--ui-surface)] p-6 sm:p-8">
          <h1 className="text-2xl font-semibold sm:text-3xl">Администрирование</h1>
          <p className="mt-4 text-[var(--ui-muted)]">Разделы администратора будут определены позже.</p>
        </section>
      </div>
    </main>
  );
}
