import { http, HttpResponse } from 'msw';

import type { NotificationEntity } from '../../../../src/features/notifications/model/types/notifications.types';
import {
  clearAllNotifications,
  clearNotificationsByType,
  getNotificationItems,
  updateNotificationItem,
} from './notifications.scenario';

const TEST_API_BASE_URL = 'http://localhost';

const isHiddenNotification = (item: NotificationEntity) =>
  item.status === 'archived' || item.status === 'cleared';

const buildCountersPayload = () => {
  const activeItems = getNotificationItems().filter((item) => !isHiddenNotification(item));

  return {
    unread: activeItems.filter((item) => item.status === 'unread').length,
    system: activeItems.filter((item) => item.type === 'system').length,
    action: activeItems.filter((item) => item.type === 'action').length,
    info: activeItems.filter((item) => item.type === 'info').length,
  };
};

export const notificationsHandlers = [
  http.get(`${TEST_API_BASE_URL}/api/v1/notifications/`, async () => {
    return HttpResponse.json({
      items: getNotificationItems(),
      nextCursor: null,
    });
  }),

  http.get(`${TEST_API_BASE_URL}/api/v1/notifications/counters/`, async () => {
    return HttpResponse.json(buildCountersPayload());
  }),

  http.patch(`${TEST_API_BASE_URL}/api/v1/notifications/:notification_id/read/`, async ({ params }) => {
    const notificationId = String(params.notification_id);
    const updatedItem = updateNotificationItem(notificationId, (item) => ({ ...item, status: 'read' }));

    if (!updatedItem) {
      return HttpResponse.json({ detail: 'Notification not found' }, { status: 404 });
    }

    return HttpResponse.json(updatedItem);
  }),

  http.patch(`${TEST_API_BASE_URL}/api/v1/notifications/:notification_id/ack/`, async ({ params }) => {
    const notificationId = String(params.notification_id);
    const updatedItem = updateNotificationItem(notificationId, (item) => ({ ...item, status: 'ack' }));

    if (!updatedItem) {
      return HttpResponse.json({ detail: 'Notification not found' }, { status: 404 });
    }

    return HttpResponse.json(updatedItem);
  }),

  http.delete(`${TEST_API_BASE_URL}/api/v1/notifications/:notification_id/`, async ({ params }) => {
    const notificationId = String(params.notification_id);
    const updatedItem = updateNotificationItem(notificationId, (item) => ({ ...item, status: 'archived' }));

    if (!updatedItem) {
      return HttpResponse.json({ detail: 'Notification not found' }, { status: 404 });
    }

    return HttpResponse.json(updatedItem);
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/notifications/clear-group/:group/`, async ({ params }) => {
    const group = String(params.group);

    if (group !== 'action' && group !== 'system' && group !== 'info') {
      return HttpResponse.json({ detail: 'Unsupported group' }, { status: 400 });
    }

    clearNotificationsByType(group);

    return HttpResponse.json({ ok: true });
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/notifications/clear-all/`, async () => {
    clearAllNotifications();
    return HttpResponse.json({ ok: true });
  }),
];
