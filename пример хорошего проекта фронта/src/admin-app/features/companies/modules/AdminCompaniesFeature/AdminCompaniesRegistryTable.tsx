import type { CompanyDTO } from '@/shared/api/kubb';
import { AdminInlineQueryError } from '../../../../shared/ui/AdminInlineQueryError';
import { AdminCompanyCard } from '../../ui/AdminCompanyCard';
import { AdminCompanyCardSkeleton } from '../../ui/AdminCompanyCardSkeleton';
import { mapAdminCompanyToCompanyCard } from '../../ui/company-presentation';

interface AdminCompaniesRegistryTableProps {
  companies: CompanyDTO[];
  deletePendingCompanyId: string | null;
  errorMessage?: string;
  isError: boolean;
  isLoading: boolean;
  onDeleteCompany: (companyId: string) => Promise<boolean>;
  onOpenCompany: (companyId: string) => void;
  onRetry: () => void;
}

export const AdminCompaniesRegistryTable = ({
  companies,
  deletePendingCompanyId,
  errorMessage,
  isError,
  isLoading,
  onDeleteCompany,
  onOpenCompany,
  onRetry,
}: AdminCompaniesRegistryTableProps) => {
  const mappedCompanies = companies.map(mapAdminCompanyToCompanyCard);
  const hasCompanies = mappedCompanies.length > 0;
  const isInitialLoading = isLoading && !hasCompanies;
  const showErrorState = isError && !hasCompanies;

  return (
    <div className="flex w-full flex-col items-start justify-start gap-6 md:gap-7">
      {errorMessage && hasCompanies ? (
        <AdminInlineQueryError message={errorMessage} onRetry={onRetry} retryLabel="Повторить" />
      ) : null}

      <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-2 md:gap-5 md:px-0 xl:grid-cols-3 2xl:grid-cols-4">
        {isInitialLoading ? (
          [...Array(4)].map((_, index) => <AdminCompanyCardSkeleton key={index} />)
        ) : hasCompanies ? (
          mappedCompanies.map((company) => (
            <AdminCompanyCard
              key={company.id}
              company={company}
              onClick={() => onOpenCompany(company.id)}
              onDelete={onDeleteCompany}
              isDeletePending={deletePendingCompanyId === company.id}
            />
          ))
        ) : showErrorState ? (
          <div className="col-span-full">
            <AdminInlineQueryError message={errorMessage} onRetry={onRetry} retryLabel="Повторить" />
          </div>
        ) : (
          <div className="col-span-full py-12 text-center">
            <p className="text-text-secondary">Компании не найдены</p>
          </div>
        )}
      </div>
    </div>
  );
};
