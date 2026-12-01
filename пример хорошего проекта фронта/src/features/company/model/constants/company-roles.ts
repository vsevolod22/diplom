import type { CompanyRole } from '../types/company';

// Описывает фиксированный набор ролей компании и их права.
export const COMPANY_ROLE_DEFINITIONS: CompanyRole[] = [
  {
    id: 'admin',
    title: 'roles.admin.title',
    permissions: [
      {
        icon: 'calendar',
        scope: 'roles.admin.permissions.meetings.scope',
        description: 'roles.admin.permissions.meetings.description',
      },
      {
        icon: 'projects',
        scope: 'roles.admin.permissions.projects.scope',
        description: 'roles.admin.permissions.projects.description',
      },
      {
        icon: 'messages',
        scope: 'roles.admin.permissions.comments.scope',
        description: 'roles.admin.permissions.comments.description',
      },
      {
        icon: 'access',
        scope: 'roles.admin.permissions.access.scope',
        description: 'roles.admin.permissions.access.description',
      },
      {
        icon: 'users',
        scope: 'roles.admin.permissions.users.scope',
        description: 'roles.admin.permissions.users.description',
      },
      {
        icon: 'integrations',
        scope: 'roles.admin.permissions.integrations.scope',
        description: 'roles.admin.permissions.integrations.description',
      },
    ],
  },
  {
    id: 'member',
    title: 'roles.member.title',
    permissions: [
      {
        icon: 'calendar',
        scope: 'roles.member.permissions.meetings.scope',
        description: 'roles.member.permissions.meetings.description',
      },
      {
        icon: 'projects',
        scope: 'roles.member.permissions.projects.scope',
        description: 'roles.member.permissions.projects.description',
      },
      {
        icon: 'messages',
        scope: 'roles.member.permissions.comments.scope',
        description: 'roles.member.permissions.comments.description',
      },
      {
        icon: 'access',
        scope: 'roles.member.permissions.access.scope',
        description: 'roles.member.permissions.access.description',
      },
      {
        icon: 'users',
        scope: 'roles.member.permissions.users.scope',
        description: 'roles.member.permissions.users.description',
      },
      {
        icon: 'integrations',
        scope: 'roles.member.permissions.integrations.scope',
        description: 'roles.member.permissions.integrations.description',
      },
    ],
  },
];
