import {
  useMeetingsGetListMeetingsApiV1Meeting,
  useStatRouterGetStatApiV1AdminStat,
  type CompanyDTO,
  type MeetingListResponseDTO,
  type StatDTO,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { useMemo } from 'react';
import {
  getAdminMeetingItems,
  normalizeAdminMeetingAccess,
} from '../../../../shared/lib/admin-meeting-utils';
import { useAdminAppSupportTicketsQuery } from '../../../support/model/api/queries';
import { adminAppSupportDefaultFilters } from '../../../support/model/form/schema';
import { getAdminAppCompanyMembersCount } from '../../ui/company-presentation';

interface AdminCompanyAnalyticsCard {
  description: string;
  label: string;
  value: string;
}

export type AdminCompanyAnalyticsPeriod = 'day' | 'week' | 'month' | 'all';

const ADMIN_COMPANY_ANALYTICS_PERIOD_DAYS: Record<Exclude<AdminCompanyAnalyticsPeriod, 'all'>, number> = {
  day: 1,
  week: 7,
  month: 30,
};

const ADMIN_COMPANY_TOKENS_PERIOD_DESCRIPTION: Record<AdminCompanyAnalyticsPeriod, string> = {
  day: 'Суммарный расход за день',
  week: 'Суммарный расход за неделю',
  month: 'Суммарный расход за месяц',
  all: 'Суммарный расход за все время',
};

const ADMIN_COMPANY_COUNT_PERIOD_DESCRIPTION: Record<AdminCompanyAnalyticsPeriod, string> = {
  day: 'Активные компании за день',
  week: 'Активные компании за неделю',
  month: 'Активные компании за месяц',
  all: 'Активные компании за все время',
};

const ADMIN_COMPANY_MEETINGS_PERIOD_DESCRIPTION: Record<AdminCompanyAnalyticsPeriod, string> = {
  day: 'Количество встреч за день',
  week: 'Количество встреч за неделю',
  month: 'Количество встреч за месяц',
  all: 'Количество встреч за все время',
};

const resolveAdminCompanyStatsErrorMessage = (error: unknown): string | undefined => {
  const parsedError = parseApiError(error);

  if (typeof parsedError.detail === 'string') {
    return parsedError.detail;
  }

  return parsedError.message;
};

export const useAdminCompanyAnalytics = (
  company: CompanyDTO | null,
  period: AdminCompanyAnalyticsPeriod = 'day',
) => {
  const timeDays = period === 'all' ? 0 : ADMIN_COMPANY_ANALYTICS_PERIOD_DAYS[period];
  const {
    tickets,
    errorMessage: supportTicketsErrorMessage,
    isLoading: isSupportTicketsLoading,
  } = useAdminAppSupportTicketsQuery(adminAppSupportDefaultFilters);
  const statsQuery = useStatRouterGetStatApiV1AdminStat<StatDTO>(
    {
      params: {
        company_id: company?.id,
        days: period === 'all' ? undefined : timeDays,
      },
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: Boolean(company?.id),
        select: (response) => response.data,
      },
    },
  );
  const meetingsQuery = useMeetingsGetListMeetingsApiV1Meeting<MeetingListResponseDTO>(
    {
      params: {
        is_delete: false,
        limit: 200,
        sep: '|',
        time_days: timeDays,
      },
    },
    {
      client: kubbAuthClientConfig,
      query: {
        select: (response): MeetingListResponseDTO => response.data,
      },
    },
  );

  const companyMeetingsCount = useMemo(() => {
    if (!company) {
      return 0;
    }

    return getAdminMeetingItems(meetingsQuery.data).filter((meeting) => {
      const { companyId: accessCompanyId } = normalizeAdminMeetingAccess(meeting);
      return accessCompanyId === company.id;
    }).length;
  }, [company, meetingsQuery.data]);

  const companyTicketsCount = useMemo(() => {
    if (!company) {
      return 0;
    }

    return tickets.filter((ticket) => ticket.company === company.id).length;
  }, [company, tickets]);

  const companyActiveTicketsCount = useMemo(() => {
    if (!company) {
      return 0;
    }

    return tickets.filter((ticket) => ticket.company === company.id && ticket.status !== 'resolved').length;
  }, [company, tickets]);

  const companyMembersCount = useMemo(() => {
    if (!company) {
      return 0;
    }

    return getAdminAppCompanyMembersCount(company);
  }, [company]);

  const analyticsCards = useMemo<AdminCompanyAnalyticsCard[]>(
    () => [
      {
        label: 'Токены GigaChat',
        value: company ? String(statsQuery.data?.giga_tokens ?? 0) : '0',
        description: ADMIN_COMPANY_TOKENS_PERIOD_DESCRIPTION[period],
      },
      {
        label: 'Токены Yandex',
        value: company ? String(statsQuery.data?.yandex_tokens ?? 0) : '0',
        description: ADMIN_COMPANY_TOKENS_PERIOD_DESCRIPTION[period],
      },
      {
        label: 'Количество компаний',
        value: company ? String(statsQuery.data?.company_count ?? 0) : '0',
        description: ADMIN_COMPANY_COUNT_PERIOD_DESCRIPTION[period],
      },
      {
        label: 'Количество встреч',
        value: company ? String(statsQuery.data?.meeting_count ?? companyMeetingsCount) : '0',
        description: ADMIN_COMPANY_MEETINGS_PERIOD_DESCRIPTION[period],
      },
      {
        label: 'Участников',
        value: company ? String(companyMembersCount) : '0',
        description: 'Текущий состав участников компании.',
      },
      {
        label: 'Обращений',
        value: company ? String(companyTicketsCount) : '0',
        description: 'Всего обращений по компании.',
      },
      {
        label: 'Активных обращений',
        value: company ? String(companyActiveTicketsCount) : '0',
        description: 'Обращения со статусом не «Решено».',
      },
    ],
    [
      company,
      companyActiveTicketsCount,
      companyMeetingsCount,
      companyMembersCount,
      companyTicketsCount,
      period,
      statsQuery.data?.company_count,
      statsQuery.data?.giga_tokens,
      statsQuery.data?.meeting_count,
      statsQuery.data?.yandex_tokens,
    ],
  );

  return {
    analyticsCards,
    isAnalyticsLoading: meetingsQuery.isLoading || isSupportTicketsLoading || statsQuery.isLoading,
    meetingsErrorMessage: meetingsQuery.isError
      ? 'Не удалось загрузить встречи компании. Часть аналитики может быть неполной.'
      : undefined,
    statsErrorMessage: statsQuery.isError
      ? resolveAdminCompanyStatsErrorMessage(statsQuery.error)
      : undefined,
    supportTicketsErrorMessage,
  };
};
