import Logo from '@/assets/icons/logo.svg?react';
import Users from '@/assets/icons/TwoUsers.svg?react';
import { useCurrentUser } from '@/features/auth';
import { useIsMobile } from '@/shared/hooks';
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { buildAvatarCacheBustedUrl, normalizeAvatarUrl } from '@/shared/utils/avatarCache';
import { cn, formatParticipantsText } from '@/shared/utils';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { COMPANY_ROLE_DEFINITIONS } from '../../model/constants/company-roles';
import { companyTabs, type CompanyTabValue } from '../../model/constants/company-tabs';
import {
  mapCompanyMembersToUserCards,
  mapCompanyRolesToRoleCards,
} from '../../model/utils/company-page.ui-mappers';
import { resolveCompanyMembersAccess } from '../../model/utils/company-page-members';
import { useCompanyPageFlowStore } from '../../model/store/use-company-page-flow-store';
import type { Company } from '../../model/types/company';
import RoleCard from '../../ui/RoleCard';
import UserCard from '../../ui/UserCard';

interface CompanyOverviewSectionProps {
  company: Company | null;
}

/**
 * Отображает обзор компании и держит view-specific derivation рядом с UI.
 * Секция сама читает tab/action flow из store и готовит card actions для overview UI.
 * @param company Данные компании для заголовка и описания.
 * @returns Основную секцию обзора компании.
 */
export const CompanyOverviewSection = ({ company }: CompanyOverviewSectionProps) => {
  const { t } = useTranslation('company');
  const { user } = useCurrentUser();
  const isMobile = useIsMobile();

  const activeTab = useCompanyPageFlowStore((state) => state.activeTab);
  const setActiveTab = useCompanyPageFlowStore((state) => state.setActiveTab);
  const openMemberDialog = useCompanyPageFlowStore((state) => state.openMemberDialog);
  const openAddMemberDialog = useCompanyPageFlowStore((state) => state.openAddMemberDialog);
  const setPendingDeleteMember = useCompanyPageFlowStore((state) => state.setPendingDeleteMember);

  const members = company?.members ?? [];
  const companyTitle = company?.title || t('defaults.company_name');
  const logoBaseUrl = useMemo(() => normalizeAvatarUrl(company?.image_url) || null, [company?.image_url]);
  const [logoVersion, setLogoVersion] = useState(() => (logoBaseUrl ? Date.now() : 0));
  const previousLogoBaseUrlRef = useRef<string | null>(logoBaseUrl);

  useEffect(() => {
    if (!logoBaseUrl) {
      previousLogoBaseUrlRef.current = null;
      setLogoVersion((prev) => (prev === 0 ? prev : 0));
      return;
    }

    if (previousLogoBaseUrlRef.current === logoBaseUrl) {
      return;
    }

    previousLogoBaseUrlRef.current = logoBaseUrl;
    setLogoVersion(Date.now());
  }, [logoBaseUrl]);

  const logoUrl = useMemo(() => {
    if (!logoBaseUrl) {
      return null;
    }

    const version = logoVersion || Date.now();
    return buildAvatarCacheBustedUrl(logoBaseUrl, version);
  }, [logoBaseUrl, logoVersion]);

  const handleAddMemberClick = () => {
    openAddMemberDialog();
  };

  const handleMemberEdit = (memberId: string) => {
    openMemberDialog(memberId);
  };

  const handleMemberDelete = (memberId: string) => {
    if (user?.id && memberId === user.id) {
      toast.warning(t('member_delete.self_forbidden'));
      return;
    }

    setPendingDeleteMember({
      id: memberId,
      full_name: members.find((member) => member.id === memberId)?.full_name,
    });
  };

  const { canManageMembers, handlers } = resolveCompanyMembersAccess({
    user,
    onEdit: handleMemberEdit,
    onDelete: handleMemberDelete,
  });

  const userCards = mapCompanyMembersToUserCards(members, {
    currentUserId: user?.id,
    onEdit: handlers?.onEdit,
    onDelete: handlers?.onDelete,
  });
  const roleCards = mapCompanyRolesToRoleCards(COMPANY_ROLE_DEFINITIONS);
  const resolvedOnAddMember = canManageMembers ? handleAddMemberClick : undefined;

  // Преобразует строковое значение вкладки в тип раздела обзора.
  const handleTabValueChange = (value: string) => {
    setActiveTab(value as CompanyTabValue);
  };

  return (
    <main className="container mx-auto flex flex-col gap-6 px-5 py-6 lg:px-16 lg:py-19">
      <header className="flex flex-col gap-4 md:gap-7.5">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={companyTitle}
            className="block aspect-square size-10 rounded-lg object-cover lg:size-22"
          />
        ) : (
          <Logo className="size-10 lg:size-22" />
        )}
        <div className="flex flex-col gap-4 lg:gap-5">
          <h1 className="font-semibold text-3xl lg:text-4xl leading-tight">{companyTitle}</h1>
          <div className="inline-flex items-center gap-2">
            <Users className="fill-foreground" />
            <span>{formatParticipantsText(members.length)}</span>
          </div>
          <p className="text-pretty leading-relaxed">
            {company?.desc || t('defaults.no_description_fallback')}
          </p>
        </div>
      </header>
      <Tabs value={activeTab} onValueChange={handleTabValueChange} className="flex flex-col gap-6">
        <div className="flex flex-col gap-6 lg:gap-3 md:flex-row md:items-center md:justify-between">
          <TabsList className="flex gap-1 rounded-xl bg-fill-secondary p-1.25 light:bg-white">
            {companyTabs.map((tab) => (
              <TabsTrigger
                key={tab.value}
                id={`company-${tab.value}-tab`}
                value={tab.value}
                className={cn(
                  'rounded-lg px-4 py-1 text-text-secondary data-[state=active]:bg-fill-tertiary data-[state=active]:text-text-quaternary',
                  'border-none data-[state=active]:border-none dark:data-[state=active]:font-medium',
                )}
              >
                {t(tab.label)}
              </TabsTrigger>
            ))}
          </TabsList>
          {!isMobile && resolvedOnAddMember && (
            <Button type="button" onClick={resolvedOnAddMember}>
              {t('overview.add_member')}
            </Button>
          )}
          {isMobile && resolvedOnAddMember && (
            <div className="flex justify-between">
              <h2 className="font-semibold text-2xl">{t('overview.members_title')}</h2>
              <Button type="button" onClick={resolvedOnAddMember}>
                {t('overview.add_member')}
              </Button>
            </div>
          )}
        </div>
        <TabsContent value="users" id="company-users-panel">
          <ul role="list" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {userCards.map((companyUser) => (
              <li key={companyUser.id}>
                <UserCard {...companyUser} />
              </li>
            ))}
          </ul>
        </TabsContent>
        <TabsContent value="roles" id="company-roles-panel">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {roleCards.map((role) => (
              <RoleCard key={role.id} {...role} />
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </main>
  );
};

export default CompanyOverviewSection;
