import type { CompanyDTO } from '@/shared/api/kubb';
import { sanitizeAvatar } from '@/shared/utils';
import { resolveAdminAppCompanyStatus } from '../model/company-status';

export interface AdminCompanyCardTeamMember {
  avatar: string | null;
  id: string;
  name: string;
}

export interface AdminCompanyCardData {
  additionalMembersCount: number;
  createdAtLabel: string;
  id: string;
  status: 'active' | 'deleted' | 'frozen';
  statusLabel: string;
  teamMembers: AdminCompanyCardTeamMember[];
  title: string;
}

export const getAdminAppCompanyMembersCount = (company: CompanyDTO) => {
  return Array.isArray(company.members) ? company.members.length : 0;
};

export const getAdminAppCompanyStatusLabel = (company: CompanyDTO) => {
  if (company.is_delete) {
    return 'Удалена';
  }

  return resolveAdminAppCompanyStatus(company) === 'active' ? 'Активна' : 'Заморожена';
};

export const getAdminAppCompanyStatusClassName = (company: CompanyDTO) => {
  if (company.is_delete) {
    return 'border-rose-500/30 bg-rose-500/10 text-rose-200';
  }

  return resolveAdminAppCompanyStatus(company) === 'active'
    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
    : 'border-amber-500/30 bg-amber-500/10 text-amber-200';
};

export const mapAdminCompanyToCompanyCard = (company: CompanyDTO): AdminCompanyCardData => {
  let formattedDate = 'N/A';

  if (company.created_at) {
    try {
      const date = new Date(company.created_at);
      formattedDate = date.toLocaleDateString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
      });
    } catch {
      formattedDate = 'N/A';
    }
  }

  const members = Array.isArray(company.members) ? company.members : [];
  const status = company.is_delete
    ? 'deleted'
    : resolveAdminAppCompanyStatus(company) === 'active'
      ? 'active'
      : 'frozen';

  return {
    id: company.id,
    title: company.title,
    status,
    statusLabel: getAdminAppCompanyStatusLabel(company),
    createdAtLabel: formattedDate,
    teamMembers: members.slice(0, 4).map((member, index) => ({
      id: member.id ?? String(index),
      name: member.full_name ?? member.email ?? '',
      avatar: sanitizeAvatar(member.image_url),
    })),
    additionalMembersCount: Math.max(0, members.length - 4),
  };
};
