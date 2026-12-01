import { useMemo, useState } from 'react';
import { useAdminAppDeleteCompanyMutation } from '../../companies/model/api/mutations';
import { useAdminAppCompaniesRegistryQuery } from '../../companies/model/api/queries';
import { adminAppCompaniesDefaultFilters } from '../../companies/model/form/schema';
import { mapAdminCompanyToCompanyCard } from '../../companies/ui/company-presentation';
import { useAdminAppSupportTicketsQuery } from '../../support/model/api/queries';
import { adminAppSupportDefaultFilters } from '../../support/model/form/schema';
import { useAdminAppOverviewStatsQuery } from './api/queries';

const OVERVIEW_COMPANIES_LIMIT = 4;
const OVERVIEW_SUPPORT_TICKETS_LIMIT = 4;

export type AdminOverviewStatsPeriod = 'day' | 'week' | 'month' | 'all';

const ADMIN_OVERVIEW_STATS_PERIOD_DAYS: Record<Exclude<AdminOverviewStatsPeriod, 'all'>, number> = {
  day: 1,
  week: 7,
  month: 30,
};

const ADMIN_OVERVIEW_STATS_PERIOD_DESCRIPTION: Record<AdminOverviewStatsPeriod, string> = {
  day: 'Суммарный расход за день',
  week: 'Суммарный расход за неделю',
  month: 'Суммарный расход за месяц',
  all: 'Суммарный расход за все время',
};

const ADMIN_OVERVIEW_COMPANIES_PERIOD_DESCRIPTION: Record<AdminOverviewStatsPeriod, string> = {
  day: 'Активные компании за день',
  week: 'Активные компании за неделю',
  month: 'Активные компании за месяц',
  all: 'Активные компании за все время',
};

const ADMIN_OVERVIEW_MEETINGS_PERIOD_DESCRIPTION: Record<AdminOverviewStatsPeriod, string> = {
  day: 'Количество встреч за день',
  week: 'Количество встреч за неделю',
  month: 'Количество встреч за месяц',
  all: 'Количество встреч за все время',
};

export const useAdminOverviewDashboard = () => {
  const [deletePendingCompanyId, setDeletePendingCompanyId] = useState<string | null>(null);
  const [statsPeriod, setStatsPeriod] = useState<AdminOverviewStatsPeriod>('day');
  const { deleteCompanyAsync } = useAdminAppDeleteCompanyMutation();
  const overviewStatsQuery = useAdminAppOverviewStatsQuery({
    days: statsPeriod === 'all' ? undefined : ADMIN_OVERVIEW_STATS_PERIOD_DAYS[statsPeriod],
  });
  const companiesQuery = useAdminAppCompaniesRegistryQuery(adminAppCompaniesDefaultFilters);
  const ticketsQuery = useAdminAppSupportTicketsQuery(adminAppSupportDefaultFilters);

  const recentCompanies = useMemo(
    () => companiesQuery.companies.slice(0, OVERVIEW_COMPANIES_LIMIT).map(mapAdminCompanyToCompanyCard),
    [companiesQuery.companies],
  );
  const recentSupportTickets = useMemo(
    () => ticketsQuery.tickets.slice(0, OVERVIEW_SUPPORT_TICKETS_LIMIT),
    [ticketsQuery.tickets],
  );
  const overviewStats = useMemo(
    () => [
      {
        label: 'Токены GigaChat',
        value: overviewStatsQuery.isLoading ? '...' : String(overviewStatsQuery.stats?.giga_tokens ?? 0),
        description: ADMIN_OVERVIEW_STATS_PERIOD_DESCRIPTION[statsPeriod],
      },
      {
        label: 'Токены Yandex',
        value: overviewStatsQuery.isLoading ? '...' : String(overviewStatsQuery.stats?.yandex_tokens ?? 0),
        description: ADMIN_OVERVIEW_STATS_PERIOD_DESCRIPTION[statsPeriod],
      },
      {
        label: 'Количество компаний',
        value: overviewStatsQuery.isLoading ? '...' : String(overviewStatsQuery.stats?.company_count ?? 0),
        description: ADMIN_OVERVIEW_COMPANIES_PERIOD_DESCRIPTION[statsPeriod],
      },
      {
        label: 'Количество встреч',
        value: overviewStatsQuery.isLoading ? '...' : String(overviewStatsQuery.stats?.meeting_count ?? 0),
        description: ADMIN_OVERVIEW_MEETINGS_PERIOD_DESCRIPTION[statsPeriod],
      },
    ],
    [overviewStatsQuery.isLoading, overviewStatsQuery.stats, statsPeriod],
  );

  const deleteCompany = async (companyId: string) => {
    setDeletePendingCompanyId(companyId);

    try {
      await deleteCompanyAsync(companyId);
      return true;
    } catch {
      const refreshedCompanies = (await companiesQuery.refetch()).data ?? [];
      return !refreshedCompanies.some((company) => company.id === companyId);
    } finally {
      setDeletePendingCompanyId((currentPendingCompanyId) =>
        currentPendingCompanyId === companyId ? null : currentPendingCompanyId,
      );
    }
  };

  return {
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
  };
};
