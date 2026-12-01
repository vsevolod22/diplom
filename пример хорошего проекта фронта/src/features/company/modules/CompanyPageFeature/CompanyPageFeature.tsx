import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentUser } from '@/features/auth';
import { useCompanyDetails } from '../../model/api/use-company-details';
import { useCompanyPageFlowStore } from '../../model/store/use-company-page-flow-store';
import { CompanyOverviewError } from '../CompanyOverview/CompanyOverviewError';
import CompanyOverviewSection from '../CompanyOverview/CompanyOverviewSection';
import { CompanyOverviewSkeleton } from '../CompanyOverview/CompanyOverviewSkeleton';
import CompanyMemberAddDialog from '../MemberAddDialog/CompanyMemberAddDialog';
import CompanyMemberDeleteDialog from '../MemberDeleteDialog/CompanyMemberDeleteDialog';
import CompanyMemberEditDialog from '../MemberEditDialog/CompanyMemberEditDialog';

/**
 * Собирает company page целиком внутри feature-модуля: auth/query boundaries, flow store
 * и dialogs.
 * @returns Feature-level composition для страницы компании.
 */
export const CompanyPageFeature = () => {
  const { t } = useTranslation('company');
  const { user, isLoading: isUserLoading } = useCurrentUser();

  const editingMemberId = useCompanyPageFlowStore((state) => state.editingMemberId);
  const resetFlow = useCompanyPageFlowStore((state) => state.reset);
  const companyId = user?.company_id ?? undefined;

  const {
    company,
    hasData,
    isInitialLoading: isCompanyInitialLoading,
    isError: isCompanyError,
    errorMessage,
    refetch,
  } = useCompanyDetails(companyId);

  useEffect(() => {
    resetFlow();
    return () => {
      resetFlow();
    };
  }, [resetFlow]);

  const selectedMember = company?.members.find((member) => member.id === editingMemberId);
  const hasNoCompany = !companyId && !isUserLoading;
  const isInitialLoading = isUserLoading || isCompanyInitialLoading;
  const isFatalError = !isInitialLoading && !hasData && (isCompanyError || !companyId);

  return (
    <>
      {hasNoCompany ? (
        <CompanyOverviewError message={t('errors.no_company_assigned')} />
      ) : isInitialLoading ? (
        <CompanyOverviewSkeleton />
      ) : isFatalError ? (
        <CompanyOverviewError message={errorMessage ?? t('errors.company_load_failed')} onRetry={refetch} />
      ) : (
        <CompanyOverviewSection company={company} />
      )}
      <CompanyMemberEditDialog companyId={companyId} selectedMember={selectedMember} />
      <CompanyMemberAddDialog companyId={companyId} currentUserEmail={user?.email} />
      <CompanyMemberDeleteDialog />
    </>
  );
};
