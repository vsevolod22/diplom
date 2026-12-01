import { Button } from '@/shared/ui/Button/Button';
import { Link } from 'react-router-dom';
import { ADMIN_APP_ROUTE_PATHS } from '../config/route-paths';

export const AdminRouteErrorPage = () => {
  return (
    <main className="grid min-h-screen place-content-center bg-background px-6 py-12 text-text-tertiary">
      <section className="flex w-full max-w-xl flex-col gap-5 rounded-2xl border border-fill-quaternary bg-fill-primary p-6 shadow-[0_24px_80px_rgba(0,0,0,0.18)]">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-text-quaternary">Ошибка админ-панели</h1>
          <p className="text-sm leading-6 text-text-secondary">
            Не удалось открыть раздел. Вернитесь к обзору и повторите действие.
          </p>
        </div>
        <Button asChild className="w-fit">
          <Link to={ADMIN_APP_ROUTE_PATHS.overview}>К обзору</Link>
        </Button>
      </section>
    </main>
  );
};
