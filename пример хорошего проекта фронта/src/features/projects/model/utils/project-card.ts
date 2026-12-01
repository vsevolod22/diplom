import type { ProjectDTO } from '@/shared/api/kubb/types';
import { formatDate, sanitizeAvatar } from '@/shared/utils';
import type { Project } from '../types';
import { ensureProjectMemberId } from './project-members';

type ProjectMember = NonNullable<NonNullable<ProjectDTO['members']>[number]>;

interface TransformProjectToCardOptions {
  emptyDateLabel?: string;
}

const formatProjectCardDate = (createdAt: string | null | undefined, emptyDateLabel: string): string => {
  const formattedDate = formatDate(createdAt ?? undefined);
  return formattedDate === '—' ? emptyDateLabel : formattedDate;
};

export const getProjectCreatedAtTimestamp = (project: ProjectDTO): number => {
  const timestamp = project.created_at ? new Date(project.created_at).getTime() : 0;
  return Number.isFinite(timestamp) ? timestamp : 0;
};

export const transformProjectToCard = (
  apiProject: ProjectDTO,
  options: TransformProjectToCardOptions = {},
): Project => {
  const emptyDateLabel = options.emptyDateLabel ?? 'N/A';
  const members = Array.isArray(apiProject.members) ? apiProject.members : [];

  return {
    id: apiProject.id ? String(apiProject.id) : '',
    title: apiProject.title || '',
    status: apiProject.status || 'active',
    createdAt: formatProjectCardDate(apiProject.created_at, emptyDateLabel),
    teamMembers: members.slice(0, 4).map((member: ProjectMember) => ({
      id: ensureProjectMemberId(member.id ?? member.email, 'project-card-member'),
      name: member.full_name || member.email || '',
      avatar: sanitizeAvatar(member.image_url),
    })),
    additionalMembersCount: Math.max(0, members.length - 4),
  };
};
