import { DASHBOARD_LAYOUT_ROUTE_ID } from '@/app/providers/router/routes/routes';
import { appSessionManager, type CurrentUser } from '@/features/auth';
import { useAuthenticationReadUserMeApiV1AuthUsersMe } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { Button } from '@/shared/ui';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useRouteLoaderData } from 'react-router-dom';

/**
 * Auth уже подтверждён middleware.
 * Здесь остаётся только бизнес-ветка "нет компании" и отдельная ветка на случай,
 * если текущий пользователь не был проброшен в loader context.
 */
export const DashboardAccessBoundary = () => {
  const { t } = useTranslation('company');
  const loaderUser = useRouteLoaderData(DASHBOARD_LAYOUT_ROUTE_ID) as CurrentUser | null | undefined;
  const { data, isFetching, isError, error, refetch } = useAuthenticationReadUserMeApiV1AuthUsersMe<CurrentUser>({
    client: kubbAuthClientConfig,
    query: {
      enabled: false,
      select: (response) => response.data,
    },
  });
  const currentUser = data ?? loaderUser ?? null;

  const handleRefetch = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const handleLogout = useCallback(() => {
    void appSessionManager.logout();
  }, []);

  if (!currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 py-10">
        <div className="w-full max-w-xl space-y-4 rounded-3xl border border-fill-quaternary bg-fill-secondary px-8 py-10 text-center shadow-lg">
          <div className="space-y-2">
            <p className="text-sm font-semibold uppercase tracking-widest text-text-tertiary">
              {t('guard.access_limited')}
            </p>
            <h1 className="text-2xl font-semibold leading-tight text-text-primary md:text-3xl">
              {t('guard.unavailable_title', {
                defaultValue: 'Не удалось подтвердить доступ к кабинету',
              })}
            </h1>
            <p className="text-base text-text-secondary">
              {isError && error instanceof Error
                ? error.message
                : t('guard.unavailable_description', {
                    defaultValue: 'Повторите попытку или выполните вход заново.',
                  })}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <Button size="md" onClick={handleRefetch} disabled={isFetching}>
              {isFetching ? t('guard.refreshing') : t('guard.refresh')}
            </Button>
            <Button size="md" variant="secondary" onClick={handleLogout}>
              {t('guard.logout')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser.company_id) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 py-10">
        <div className="w-full max-w-xl space-y-4 rounded-3xl border border-fill-quaternary bg-fill-secondary px-8 py-10 text-center shadow-lg">
          <div className="space-y-2">
            <p className="text-sm font-semibold uppercase tracking-widest text-text-tertiary">
              {t('guard.access_limited')}
            </p>
            <h1 className="text-2xl font-semibold leading-tight text-text-primary md:text-3xl">
              {t('guard.no_company_title')}
            </h1>
            <p className="text-base text-text-secondary">{t('guard.contact_admin')}</p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <Button size="md" onClick={handleRefetch} disabled={isFetching}>
              {isFetching ? t('guard.refreshing') : t('guard.refresh')}
            </Button>
            <Button size="md" variant="secondary" onClick={handleLogout}>
              {t('guard.logout')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
};
