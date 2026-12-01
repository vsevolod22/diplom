export type NotificationType = 'info' | 'action' | 'system';
export type NotificationStatus = 'unread' | 'read' | 'ack' | 'cleared' | 'archived';

export interface NotificationEntity {
  id: string;
  eventKey: string | null;
  updatedFields: string[];
  type: NotificationType;
  priority: number | null;
  status: NotificationStatus;
  title: string;
  body: string;
  aggregateCount: number;
  createdAt: string;
  updatedAt: string | null;
  contextUrl: string | null;
  targetCommentId: string | null;
  targetReplyToId: string | null;
  actorName: string | null;
  actorInitials: string | null;
  actorAvatarUrl: string | null;
}

export interface NotificationsListResult {
  items: NotificationEntity[];
  nextCursor: string | null;
}

export interface NotificationCounters {
  unread: number;
  system: number;
  action: number;
  info: number;
}

export type NotificationGroupType = 'important' | 'system' | 'info';

export interface NotificationGroupsData {
  important: NotificationEntity[];
  system: NotificationEntity[];
  info: NotificationEntity[];
}
