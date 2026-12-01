import type { SettingsNotificationCategoryDefinition } from '@/features/notifications/model/types/settings-notifications.types';

export const SETTINGS_NOTIFICATION_CATEGORIES: readonly SettingsNotificationCategoryDefinition[] = [
  {
    id: 'informational',
    tone: 'informational',
    badgeKey: 'settings.groups.informational.badge',
    titleKey: 'settings.groups.informational.title',
    descriptionKey: 'settings.groups.informational.description',
    canToggle: true,
    defaultEnabled: true,
    items: [
      {
        id: 'comments',
        titleKey: 'settings.items.comments.title',
        descriptionKey: 'settings.items.comments.description',
        defaultEnabled: true,
      },
      {
        id: 'meetings',
        titleKey: 'settings.items.meetings.title',
        descriptionKey: 'settings.items.meetings.description',
        defaultEnabled: true,
      },
      {
        id: 'projects',
        titleKey: 'settings.items.projects.title',
        descriptionKey: 'settings.items.projects.description',
        defaultEnabled: true,
      },
      {
        id: 'platform_updates',
        titleKey: 'settings.items.platform_updates.title',
        descriptionKey: 'settings.items.platform_updates.description',
        defaultEnabled: true,
      },
    ],
  },
  {
    id: 'important',
    tone: 'attention',
    badgeKey: 'settings.groups.important.badge',
    titleKey: 'settings.groups.important.title',
    descriptionKey: 'settings.groups.important.description',
    canToggle: true,
    defaultEnabled: true,
    items: [
      {
        id: 'todo_list',
        titleKey: 'settings.items.todo_list.title',
        descriptionKey: 'settings.items.todo_list.description',
        defaultEnabled: true,
      },
      {
        id: 'meeting_summary_generation',
        titleKey: 'settings.items.meeting_summary_generation.title',
        descriptionKey: 'settings.items.meeting_summary_generation.description',
        defaultEnabled: true,
      },
      {
        id: 'projects_meetings',
        titleKey: 'settings.items.projects_meetings.title',
        descriptionKey: 'settings.items.projects_meetings.description',
        defaultEnabled: true,
      },
      {
        id: 'roles_access',
        titleKey: 'settings.items.roles_access.title',
        descriptionKey: 'settings.items.roles_access.description',
        defaultEnabled: true,
      },
    ],
  },
  {
    id: 'system',
    tone: 'system',
    badgeKey: 'settings.groups.system.badge',
    titleKey: 'settings.groups.system.title',
    descriptionKey: 'settings.groups.system.description',
    canToggle: false,
    defaultEnabled: true,
    items: [],
  },
] as const;
