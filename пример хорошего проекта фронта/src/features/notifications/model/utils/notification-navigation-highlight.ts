import type { NotificationEntity } from '../types/notifications.types';
import {
  publishNotificationNavigationHighlight,
  type NotificationNavigationEntityType,
  type NotificationNavigationHighlightScope,
} from '@/shared/utils/notification-navigation-highlight';

const PROJECT_PATH_PATTERN = /^\/projects\/([^/?#]+)/i;
const MEETING_PATH_PATTERN = /^\/meetings\/([^/?#]+)/i;

const normalizeValue = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
};

const normalizeFieldName = (value: string): string => {
  return value.trim().toLowerCase().replace(/[\s.-]+/g, '_');
};

const resolveContextPath = (contextUrl: string): string | null => {
  const trimmed = contextUrl.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const baseOrigin = typeof window === 'undefined' ? 'https://notifications.local' : window.location.origin;
    return new URL(trimmed, baseOrigin).pathname;
  } catch {
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }
};

const resolveEntityTarget = (
  contextUrl: string,
): { entityType: NotificationNavigationEntityType; entityId: string | null; path: string } | null => {
  const path = resolveContextPath(contextUrl);
  if (!path) {
    return null;
  }

  const projectMatch = path.match(PROJECT_PATH_PATTERN);
  if (projectMatch) {
    return {
      entityType: 'project',
      entityId: projectMatch[1] ?? null,
      path,
    };
  }

  const meetingMatch = path.match(MEETING_PATH_PATTERN);
  if (meetingMatch) {
    return {
      entityType: 'meeting',
      entityId: meetingMatch[1] ?? null,
      path,
    };
  }

  return null;
};

const hasAnyField = (fields: Set<string>, candidates: readonly string[]): boolean => {
  return candidates.some((candidate) => fields.has(candidate));
};

const resolveProjectScopes = (notification: NotificationEntity): NotificationNavigationHighlightScope[] => {
  const normalizedFields = new Set(notification.updatedFields.map(normalizeFieldName));

  if (normalizedFields.size === 0) {
    return ['project-title', 'project-description'];
  }

  const scopes = new Set<NotificationNavigationHighlightScope>();

  if (hasAnyField(normalizedFields, ['title', 'name', 'project_title'])) {
    scopes.add('project-title');
  }

  if (hasAnyField(normalizedFields, ['description', 'desc', 'project_description', 'project_desc'])) {
    scopes.add('project-description');
  }

  if (scopes.size === 0) {
    scopes.add('project-title');
    scopes.add('project-description');
  }

  return Array.from(scopes);
};

const resolveMeetingScopes = (notification: NotificationEntity): NotificationNavigationHighlightScope[] => {
  const normalizedEventKey = normalizeValue(notification.eventKey);
  const normalizedFields = new Set(notification.updatedFields.map(normalizeFieldName));

  if (normalizedEventKey === 'meeting.summary_updated') {
    return ['meeting-summary'];
  }

  if (normalizedEventKey === 'meeting.transcribe_updated' || normalizedEventKey === 'meeting.transcript_updated') {
    return ['meeting-transcript'];
  }

  if (hasAnyField(normalizedFields, ['summary'])) {
    return ['meeting-summary'];
  }

  if (
    hasAnyField(normalizedFields, [
      'transcript',
      'transcribe',
      'transcription',
      'transcript_text',
      'transcription_text',
    ])
  ) {
    return ['meeting-transcript'];
  }

  if (normalizedFields.size === 0) {
    return ['meeting-title', 'meeting-datetime'];
  }

  const scopes = new Set<NotificationNavigationHighlightScope>();

  if (hasAnyField(normalizedFields, ['title', 'name', 'meeting_title'])) {
    scopes.add('meeting-title');
  }

  if (
    hasAnyField(normalizedFields, [
      'date',
      'time',
      'datetime',
      'start_date',
      'start_time',
      'start_datetime',
      'meeting_date',
      'meeting_time',
    ])
  ) {
    scopes.add('meeting-datetime');
  }

  if (scopes.size === 0) {
    scopes.add('meeting-title');
    scopes.add('meeting-datetime');
  }

  return Array.from(scopes);
};

const resolveHighlightScopes = (
  notification: NotificationEntity,
  entityType: NotificationNavigationEntityType,
): NotificationNavigationHighlightScope[] => {
  const normalizedEventKey = normalizeValue(notification.eventKey);

  if (entityType === 'project') {
    if (normalizedEventKey !== 'project.updated' && normalizedEventKey !== 'project.changed') {
      return [];
    }

    return resolveProjectScopes(notification);
  }

  if (
    normalizedEventKey === 'meeting.updated' ||
    normalizedEventKey === 'meeting.changed' ||
    normalizedEventKey === 'meeting.summary_updated' ||
    normalizedEventKey === 'meeting.transcribe_updated' ||
    normalizedEventKey === 'meeting.transcript_updated'
  ) {
    return resolveMeetingScopes(notification);
  }

  return [];
};

export const publishNotificationHighlightForNavigation = (notification: NotificationEntity) => {
  if (!notification.contextUrl) {
    return null;
  }

  const target = resolveEntityTarget(notification.contextUrl);
  if (!target) {
    return null;
  }

  const scopes = resolveHighlightScopes(notification, target.entityType);
  if (scopes.length === 0) {
    return null;
  }

  return publishNotificationNavigationHighlight({
    entityType: target.entityType,
    entityId: target.entityId,
    path: target.path,
    eventKey: notification.eventKey,
    scopes,
  });
};
