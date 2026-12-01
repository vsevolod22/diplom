import { useDebounceValue, useIsMobile } from '@/shared/hooks';
import { Button } from '@/shared/ui';
import { AdminSearchField } from '../../../../shared/ui/AdminSearchField';
import { Plus } from 'lucide-react';
import { memo, useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useAdminAppDeleteCompanyMutation } from '../../model/api/mutations';
import { useAdminAppCompaniesRegistryQuery } from '../../model/api/queries';
import { useAdminAppCompaniesRegistryStore } from '../../model/store/use-admin-app-companies-registry-store';
import {
  selectAdminAppCompaniesCommittedFilters,
  selectAdminAppCompaniesRegistryActions,
} from '../../model/store/selectors';
import { getAdminAppCompanyDetailPath } from '../../../../shared/config/route-paths';
import { AdminCompaniesFiltersForm } from './AdminCompaniesFiltersForm';
import { AdminCompaniesRegistryTable } from './AdminCompaniesRegistryTable';
import { AdminCompanyCreateModal } from './AdminCompanyCreateModal';

const SEARCH_DEBOUNCE_MS = 300;

interface AdminCompaniesHeaderProps {
  onAddCompany: () => void;
  onDebouncedSearchChange: (value: string) => void;
}

const AdminCompaniesHeader = memo(({ onAddCompany, onDebouncedSearchChange }: AdminCompaniesHeaderProps) => {
  const isMobile = useIsMobile();
  const [searchValue, setSearchValue] = useState('');
  const debouncedSearchValue = useDebounceValue(searchValue, SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    onDebouncedSearchChange(debouncedSearchValue);
  }, [debouncedSearchValue, onDebouncedSearchChange]);

  if (isMobile) {
    return (
      <div className="flex w-full flex-col gap-4">
        <div className="flex items-center justify-between">
          <h1 className="font-inter text-[1.75rem] font-semibold leading-10 text-text-tertiary lg:text-4xl">
            Компании
          </h1>
          <Button onClick={onAddCompany} className="bg-primary hover:bg-primary-hover">
            Добавить
            <Plus className="h-4 w-4" strokeWidth={2.5} />
          </Button>
        </div>
        <AdminSearchField
          id="admin-app-companies-title"
          placeholder="Найти"
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
        />
      </div>
    );
  }

  return (
    <div className="flex w-full items-center justify-between">
      <h1 className="font-inter text-4xl font-semibold leading-10 text-text-tertiary">Компании</h1>
      <div className="flex items-center justify-end gap-3">
        <div className="max-w-72">
          <AdminSearchField
            id="admin-app-companies-title-desktop"
            placeholder="Найти"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
          />
        </div>
        <Button onClick={onAddCompany} className="bg-primary hover:bg-primary-hover">
          Добавить
          <Plus className="h-4 w-4" strokeWidth={2.5} />
        </Button>
      </div>
    </div>
  );
});

AdminCompaniesHeader.displayName = 'AdminCompaniesHeader';

export const AdminCompaniesFeature = () => {
  const navigate = useNavigate();
  const committedFilters = useAdminAppCompaniesRegistryStore(selectAdminAppCompaniesCommittedFilters);
  const { setCommittedFilters } = useAdminAppCompaniesRegistryStore(
    useShallow(selectAdminAppCompaniesRegistryActions),
  );
  const [deletePendingCompanyId, setDeletePendingCompanyId] = useState<string | null>(null);
  const [isCreateCompanyOpen, setCreateCompanyOpen] = useState(false);

  const { deleteCompanyAsync } = useAdminAppDeleteCompanyMutation();

  const { companies, errorMessage, isError, isLoading, refetch } =
    useAdminAppCompaniesRegistryQuery(committedFilters);

  const handleDebouncedSearchChange = useCallback((title: string) => {
    const { status } = useAdminAppCompaniesRegistryStore.getState().committedFilters;
    setCommittedFilters({ title, status });
  }, [setCommittedFilters]);

  const handleDeleteCompany = async (companyId: string) => {
    setDeletePendingCompanyId(companyId);

    try {
      await deleteCompanyAsync(companyId);

      return true;
    } catch {
      const refreshedCompanies = (await refetch()).data ?? [];
      return !refreshedCompanies.some((company) => company.id === companyId);
    } finally {
      setDeletePendingCompanyId((currentPendingCompanyId) =>
        currentPendingCompanyId === companyId ? null : currentPendingCompanyId,
      );
    }
  };

  const handleStatusChange = (status: string) => {
    const { title } = useAdminAppCompaniesRegistryStore.getState().committedFilters;
    setCommittedFilters({ title, status: status as typeof committedFilters.status });
  };

  return (
    <div className="flex w-full flex-col items-end justify-start gap-7 p-5 md:gap-10 md:px-8 md:py-10 lg:px-11">
      <AdminCompaniesHeader
        onAddCompany={() => setCreateCompanyOpen(true)}
        onDebouncedSearchChange={handleDebouncedSearchChange}
      />

      <div className="flex w-full flex-col items-start justify-start gap-6 md:gap-7">
        <AdminCompaniesFiltersForm
          value={committedFilters}
          onStatusChange={handleStatusChange}
        />

        <AdminCompaniesRegistryTable
          companies={companies}
          deletePendingCompanyId={deletePendingCompanyId}
          errorMessage={errorMessage}
          isError={isError}
          isLoading={isLoading}
          onDeleteCompany={handleDeleteCompany}
          onOpenCompany={(companyId) => {
            navigate(getAdminAppCompanyDetailPath(companyId));
          }}
          onRetry={() => {
            void refetch();
          }}
        />
      </div>

      <AdminCompanyCreateModal
        open={isCreateCompanyOpen}
        onOpenChange={setCreateCompanyOpen}
        onCreated={(companyId) => {
          setCreateCompanyOpen(false);
          navigate(getAdminAppCompanyDetailPath(companyId));
        }}
      />
    </div>
  );
};
