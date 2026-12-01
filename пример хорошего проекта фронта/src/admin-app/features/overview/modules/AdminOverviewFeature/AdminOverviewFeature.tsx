import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useAdminAppSupportStore } from '../../../support/model/store/use-admin-app-support-store';
import { selectAdminAppSupportActions } from '../../../support/model/store/selectors';
import { ADMIN_APP_ROUTE_PATHS, getAdminAppCompanyDetailPath } from '../../../../shared/config/route-paths';
import { useAdminOverviewDashboard } from '../../model/use-admin-overview-dashboard';
import { AdminOverviewRecentCompaniesSection } from './AdminOverviewRecentCompaniesSection';
import { AdminOverviewRecentSupportSection } from './AdminOverviewRecentSupportSection';
import { AdminOverviewStatsSection } from './AdminOverviewStatsSection';

export const AdminOverviewFeature = () => {
  const navigate = useNavigate();
  const { setSelectedTicketId } = useAdminAppSupportStore(useShallow(selectAdminAppSupportActions));
  const {
    companiesQuery,
    deleteCompany,
    deletePendingCompanyId,
    overviewStats,
    overviewStatsQuery,
    recentCompanies,
    recentSupportTickets,
    setStatsPeriod,
    statsPeriod,
    ticketsQuery,
  } = useAdminOverviewDashboard();

  return (
    <div className="flex h-full flex-col gap-7 px-5 py-7 lg:gap-10 lg:px-11 lg:py-12">
      <section className="space-y-3">
        <h1 className="text-3xl font-semibold leading-8 text-text-quaternary lg:text-4xl lg:leading-10">
          Главная
        </h1>
      </section>

      <div className="flex min-h-0 flex-1 flex-col gap-6">
        <AdminOverviewStatsSection
          activePeriod={statsPeriod}
          errorMessage={overviewStatsQuery.errorMessage}
          isError={overviewStatsQuery.isError}
          isFetching={overviewStatsQuery.isFetching}
          isLoading={overviewStatsQuery.isLoading}
          onPeriodChange={setStatsPeriod}
          stats={overviewStats}
        />

        <AdminOverviewRecentCompaniesSection
          companies={recentCompanies}
          deletePendingCompanyId={deletePendingCompanyId}
          errorMessage={companiesQuery.errorMessage}
          isError={companiesQuery.isError}
          isLoading={companiesQuery.isLoading}
          onDeleteCompany={deleteCompany}
          onOpenCompany={(companyId) => navigate(getAdminAppCompanyDetailPath(companyId))}
        />

        <AdminOverviewRecentSupportSection
          errorMessage={ticketsQuery.errorMessage}
          isError={ticketsQuery.isError}
          isLoading={ticketsQuery.isLoading}
          tickets={recentSupportTickets}
          onTicketClick={(ticketId) => {
            setSelectedTicketId(ticketId);
            navigate(ADMIN_APP_ROUTE_PATHS.support);
          }}
        />
      </div>
    </div>
  );
};
