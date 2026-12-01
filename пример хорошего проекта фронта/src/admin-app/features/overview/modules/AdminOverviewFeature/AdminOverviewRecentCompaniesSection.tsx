import { ArrowRight } from 'lucide-react';
import { Button } from '@/shared/ui';
import { Link } from 'react-router-dom';
import { AdminCompanyCard } from '../../../companies/ui/AdminCompanyCard';
import { AdminCompanyCardSkeleton } from '../../../companies/ui/AdminCompanyCardSkeleton';
import type { AdminCompanyCardData } from '../../../companies/ui/company-presentation';
import { ADMIN_APP_ROUTE_PATHS } from '../../../../shared/config/route-paths';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';

const OVERVIEW_COMPANIES_LIMIT = 4;

interface AdminOverviewRecentCompaniesSectionProps {
  companies: AdminCompanyCardData[];
  deletePendingCompanyId: string | null;
  errorMessage?: string;
  isError: boolean;
  isLoading: boolean;
  onDeleteCompany: (companyId: string) => Promise<boolean>;
  onOpenCompany: (companyId: string) => void;
}

export const AdminOverviewRecentCompaniesSection = ({
  companies,
  deletePendingCompanyId,
  errorMessage,
  isError,
  isLoading,
  onDeleteCompany,
  onOpenCompany,
}: AdminOverviewRecentCompaniesSectionProps) => {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold text-text-quaternary">Недавние компании</h2>
        <Button asChild className="gap-2">
          <Link to={ADMIN_APP_ROUTE_PATHS.companies}>
            Все компании
            <ArrowRight className="size-4" />
          </Link>
        </Button>
      </div>

      {isError ? (
        <AdminNotice tone="warning">
          {errorMessage ?? 'Не удалось загрузить компании. Попробуйте повторить позже.'}
        </AdminNotice>
      ) : null}

      <div className="flex gap-4 overflow-x-auto pb-2 xl:grid xl:grid-cols-4 xl:gap-5 xl:overflow-visible">
        {isLoading ? (
          Array.from({ length: OVERVIEW_COMPANIES_LIMIT }).map((_, index) => (
            <AdminCompanyCardSkeleton key={index} />
          ))
        ) : companies.length > 0 ? (
          companies.map((company) => (
            <AdminCompanyCard
              key={company.id}
              company={company}
              onClick={() => onOpenCompany(company.id)}
              onDelete={onDeleteCompany}
              isDeletePending={deletePendingCompanyId === company.id}
            />
          ))
        ) : (
          <div className="w-full rounded-[1.25rem] border border-fill-quaternary/70 bg-fill-secondary/70 p-6 text-sm text-text-secondary">
            Компании пока не найдены.
          </div>
        )}
      </div>
    </section>
  );
};
