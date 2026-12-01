import type { NotificationEntity } from '../../../../src/features/notifications/model/types/notifications.types';

const now = new Date();
const lessThanMinute = new Date(now.getTime() - 30 * 1000);
const lessThanHour = new Date(now.getTime() - 15 * 60 * 1000);
const lessThanDay = new Date(now.getTime() - 6 * 60 * 60 * 1000);
const yesterday = new Date(now);
yesterday.setDate(yesterday.getDate() - 1);
yesterday.setHours(0, 0, 0, 0);
const earlierThisYear = new Date(now.getFullYear(), 0, 15, 12, 0, 0, 0);
const otherYear = new Date(now.getFullYear() - 1, 6, 20, 12, 0, 0, 0);
const olderNotification = new Date(now.getFullYear() - 2, 0, 15, 12, 0, 0, 0);

const cloneNotification = (item: NotificationEntity): NotificationEntity => ({ ...item });

const MOCK_NOTIFICATIONS: NotificationEntity[] = [
  {
    id: 'notif-001',
    eventKey: null,
    updatedFields: [],
    type: 'action',
    priority: 1,
    status: 'unread',
    title: 'Maxim Gobb',
    body: 'Ответ на ЛМС Система',
    aggregateCount: 1,
    createdAt: lessThanMinute.toISOString(),
    updatedAt: null,
    contextUrl: '/meetings',
    targetCommentId: null,
    targetReplyToId: null,
    actorName: 'Maxim Gobb',
    actorInitials: 'MG',
    actorAvatarUrl: null,
  },
  {
    id: 'notif-002',
    eventKey: null,
    updatedFields: [],
    type: 'system',
    priority: 2,
    status: 'read',
    title: 'Alina Petrova',
    body: 'Комментарий в Курс UX',
    aggregateCount: 1,
    createdAt: lessThanHour.toISOString(),
    updatedAt: null,
    contextUrl: '/projects',
    targetCommentId: null,
    targetReplyToId: null,
    actorName: null,
    actorInitials: null,
    actorAvatarUrl: null,
  },
  {
    id: 'notif-003',
    eventKey: null,
    updatedFields: [],
    type: 'action',
    priority: 2,
    status: 'unread',
    title: 'Igor M.',
    body: 'Добавил в проект Прототип',
    aggregateCount: 2,
    createdAt: lessThanDay.toISOString(),
    updatedAt: null,
    contextUrl: '/projects',
    targetCommentId: null,
    targetReplyToId: null,
    actorName: 'Igor M.',
    actorInitials: 'IM',
    actorAvatarUrl: null,
  },
  {
    id: 'notif-004',
    eventKey: null,
    updatedFields: [],
    type: 'info',
    priority: null,
    status: 'unread',
    title: 'Product Team',
    body: 'Новый релиз Дизайн-система',
    aggregateCount: 1,
    createdAt: yesterday.toISOString(),
    updatedAt: null,
    contextUrl: '/settings',
    targetCommentId: null,
    targetReplyToId: null,
    actorName: 'Product Team',
    actorInitials: 'PT',
    actorAvatarUrl: null,
  },
  {
    id: 'notif-005',
    eventKey: null,
    updatedFields: [],
    type: 'info',
    priority: null,
    status: 'read',
    title: 'Elena Kuznetsova',
    body: 'Упоминание в Спринт 12',
    aggregateCount: 1,
    createdAt: earlierThisYear.toISOString(),
    updatedAt: null,
    contextUrl: null,
    targetCommentId: null,
    targetReplyToId: null,
    actorName: 'Elena Kuznetsova',
    actorInitials: 'EK',
    actorAvatarUrl: null,
  },
  {
    id: 'notif-006',
    eventKey: null,
    updatedFields: [],
    type: 'info',
    priority: null,
    status: 'read',
    title: 'Elena Kuznetsova',
    body: 'Упоминание в Спринт 12',
    aggregateCount: 1,
    createdAt: otherYear.toISOString(),
    updatedAt: null,
    contextUrl: null,
    targetCommentId: null,
    targetReplyToId: null,
    actorName: 'Elena Kuznetsova',
    actorInitials: 'EK',
    actorAvatarUrl: null,
  },
  {
    id: 'notif-009',
    eventKey: null,
    updatedFields: [],
    type: 'info',
    priority: null,
    status: 'read',
    title: 'notif-009',
    body: 'Скрытое уведомление в длинной группе',
    aggregateCount: 1,
    createdAt: olderNotification.toISOString(),
    updatedAt: null,
    contextUrl: null,
    targetCommentId: null,
    targetReplyToId: null,
    actorName: null,
    actorInitials: null,
    actorAvatarUrl: null,
  },
];

const buildDefaultItems = (): NotificationEntity[] => MOCK_NOTIFICATIONS.map(cloneNotification);

let notificationItemsState: NotificationEntity[] = buildDefaultItems();

export const getNotificationItems = (): NotificationEntity[] => notificationItemsState.map(cloneNotification);

export const setNotificationItems = (items: NotificationEntity[]) => {
  notificationItemsState = items.map(cloneNotification);
};

export const resetNotificationsScenario = () => {
  notificationItemsState = buildDefaultItems();
};

export const updateNotificationItem = (
  notificationId: string,
  updater: (current: NotificationEntity) => NotificationEntity,
): NotificationEntity | null => {
  let updatedNotification: NotificationEntity | null = null;

  notificationItemsState = notificationItemsState.map((item) => {
    if (item.id !== notificationId) {
      return item;
    }

    updatedNotification = updater(cloneNotification(item));
    return updatedNotification;
  });

  return updatedNotification ? cloneNotification(updatedNotification) : null;
};

export const clearNotificationsByType = (type: NotificationEntity['type']) => {
  notificationItemsState = notificationItemsState.map((item) =>
    item.type === type ? { ...item, status: 'cleared' } : item,
  );
};

export const clearAllNotifications = () => {
  notificationItemsState = notificationItemsState.map((item) => ({ ...item, status: 'cleared' }));
};
