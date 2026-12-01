import type {
  NotificationEntity,
  NotificationGroupsData,
  NotificationStatus,
  NotificationType,
  NotificationsListResult,
} from '../types/notifications.types';
import type { NotificationListResponseDTO, NotificationPublicDTO } from '@/shared/api/kubb/types';
import { getInitials } from '@/shared/utils/getInitials/getInitials';
import { sanitizeAvatar } from '@/shared/utils/sanitizeAvatar/sanitizeAvatar';

type UnknownRecord = Record<string, unknown>;

const NOTIFICATION_TYPES = new Set<NotificationType>(['info', 'action', 'system']);
const NOTIFICATION_STATUSES = new Set<NotificationStatus>(['unread', 'read', 'ack', 'cleared', 'archived']);
const FILES_PROXY_PATH = '/api/v1/files/';

const hasOwn = (record: UnknownRecord, key: string): boolean => {
  return Object.prototype.hasOwnProperty.call(record, key);
};

const toNowIso = (): string => new Date().toISOString();

const isRecord = (value: unknown): value is UnknownRecord => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const getField = (record: UnknownRecord, keys: readonly string[]): unknown => {
  for (const key of keys) {
    if (key in record) {
      return record[key];
    }
  }

  return undefined;
};

const hasAnyField = (record: UnknownRecord, keys: readonly string[]): boolean => {
  return keys.some((key) => hasOwn(record, key));
};

const toStringValue = (value: unknown): string | null => {
  if (typeof value === 'string') {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
};

const normalizeNotificationBody = (value?: string | null): string => {
  if (typeof value !== 'string') {
    return '';
  }

  const withBreaks = value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n');
  const withoutTags = withBreaks.replace(/<[^>]+>/g, ' ');

  return withoutTags
    .replace(/\u00A0/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const toNumberValue = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
};

const toCounterValue = (value: unknown): number | null => {
  const normalized = toNumberValue(value);
  if (normalized === null) {
    return null;
  }

  return normalized < 0 ? 0 : Math.trunc(normalized);
};

const normalizeNotificationType = (value: unknown): NotificationType | null => {
  const normalized = toStringValue(value)?.toLowerCase();
  if (!normalized) {
    return null;
  }

  if (NOTIFICATION_TYPES.has(normalized as NotificationType)) {
    return normalized as NotificationType;
  }

  if (normalized === 'informational' || normalized === 'information') {
    return 'info';
  }

  if (normalized === 'important') {
    return 'action';
  }

  if (normalized === 'alert' || normalized === 'warning') {
    return 'system';
  }

  return null;
};

const normalizeNotificationStatus = (value: unknown): NotificationStatus | null => {
  const normalized = toStringValue(value)?.toLowerCase();
  if (!normalized) {
    return null;
  }

  if (NOTIFICATION_STATUSES.has(normalized as NotificationStatus)) {
    return normalized as NotificationStatus;
  }

  if (normalized === 'acknowledged') {
    return 'ack';
  }

  return null;
};

const normalizeDateString = (value: unknown): string | null => {
  const normalized = toStringValue(value);
  if (!normalized) {
    return null;
  }

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString();
};

const parseContextUrl = (record: UnknownRecord, fallbackContextUrl: string | null = null): string | null => {
  const rawContext = getField(record, ['context']);
  if (isRecord(rawContext)) {
    if (hasAnyField(rawContext, ['url'])) {
      return toStringValue(getField(rawContext, ['url']));
    }
  }

  if (hasAnyField(record, ['contextUrl', 'context_url'])) {
    return toStringValue(getField(record, ['contextUrl', 'context_url']));
  }

  if (hasAnyField(record, ['url'])) {
    return toStringValue(getField(record, ['url']));
  }

  return fallbackContextUrl;
};

const parseEventKey = (record: UnknownRecord, fallbackEventKey: string | null = null): string | null => {
  const candidates = collectCommentTargetCandidates(record);
  return getStringFieldFromCandidates(candidates, ['eventKey', 'event_key']) ?? fallbackEventKey;
};

const getRecordField = (record: UnknownRecord, keys: readonly string[]): UnknownRecord | null => {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }

    const value = record[key];
    if (isRecord(value)) {
      return value;
    }
  }

  return null;
};

const getStringFieldFromCandidates = (
  candidates: UnknownRecord[],
  keys: readonly string[],
): string | null => {
  for (const candidate of candidates) {
    const value = toStringValue(getField(candidate, keys));
    if (value !== null) {
      return value;
    }
  }

  return null;
};

const normalizeUpdatedFieldName = (value: string): string | null => {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[\s.-]+/g, '_');
  return normalized.length > 0 ? normalized : null;
};

const parseUpdatedFieldsValue = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
      .map((item) => normalizeUpdatedFieldName(item))
      .filter((item): item is string => item !== null);
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => normalizeUpdatedFieldName(item))
      .filter((item): item is string => item !== null);
  }

  return [];
};

const pushUniqueRecord = (records: UnknownRecord[], value: UnknownRecord | null) => {
  if (value && !records.includes(value)) {
    records.push(value);
  }
};

const normalizeActorInitials = (value: string | null): string | null => {
  if (!value) {
    return null;
  }

  const compact = value.replace(/\s+/g, '').toUpperCase();
  if (compact.length <= 2) {
    return compact;
  }

  const derived = getInitials(value);
  if (derived) {
    return derived;
  }

  return compact.slice(0, 2);
};

const normalizeNotificationActorAvatarUrl = (value: string | null): string | null => {
  const normalized = sanitizeAvatar(value);
  if (!normalized) {
    return null;
  }

  if (
    normalized.startsWith('http://') ||
    normalized.startsWith('https://') ||
    normalized.startsWith('//') ||
    normalized.startsWith('/')
  ) {
    return normalized;
  }

  return `${FILES_PROXY_PATH}${encodeURIComponent(normalized)}/`;
};

const collectCommentTargetCandidates = (record: UnknownRecord): UnknownRecord[] => {
  const candidates: UnknownRecord[] = [record];
  const contextRecord = getRecordField(record, ['context']);
  const payloadRecord = getRecordField(record, ['payload', 'data']);
  const nestedPayloadRecord = payloadRecord ? getRecordField(payloadRecord, ['payload', 'data']) : null;
  const contextPayloadRecord = contextRecord ? getRecordField(contextRecord, ['payload', 'data']) : null;

  if (contextRecord) {
    candidates.push(contextRecord);
  }

  if (payloadRecord) {
    candidates.push(payloadRecord);
  }

  if (nestedPayloadRecord) {
    candidates.push(nestedPayloadRecord);
  }

  if (contextPayloadRecord) {
    candidates.push(contextPayloadRecord);
  }

  return candidates;
};

const parseUpdatedFields = (record: UnknownRecord, fallbackUpdatedFields: string[] = []): string[] => {
  const candidates = collectCommentTargetCandidates(record);
  const fields = candidates.flatMap((candidate) =>
    parseUpdatedFieldsValue(
      getField(candidate, ['updatedFields', 'updated_fields', 'changedFields', 'changed_fields', 'fields']),
    ),
  );

  if (fields.length === 0) {
    return fallbackUpdatedFields;
  }

  return Array.from(new Set(fields));
};

const collectActorCandidates = (record: UnknownRecord): UnknownRecord[] => {
  const candidates: UnknownRecord[] = [];
  const contextRecord = getRecordField(record, ['context']);
  const payloadRecord = getRecordField(record, ['payload', 'data']);
  const nestedPayloadRecord = payloadRecord ? getRecordField(payloadRecord, ['payload', 'data']) : null;
  const contextPayloadRecord = contextRecord ? getRecordField(contextRecord, ['payload', 'data']) : null;

  pushUniqueRecord(
    candidates,
    getRecordField(record, [
      'actorInfo',
      'actor_info',
      'actor',
      'initiator',
      'initiatorInfo',
      'initiator_info',
    ]),
  );
  pushUniqueRecord(
    candidates,
    contextRecord
      ? getRecordField(contextRecord, [
          'actorInfo',
          'actor_info',
          'actor',
          'initiator',
          'initiatorInfo',
          'initiator_info',
        ])
      : null,
  );
  pushUniqueRecord(
    candidates,
    payloadRecord
      ? getRecordField(payloadRecord, [
          'actorInfo',
          'actor_info',
          'actor',
          'initiator',
          'initiatorInfo',
          'initiator_info',
        ])
      : null,
  );
  pushUniqueRecord(
    candidates,
    nestedPayloadRecord
      ? getRecordField(nestedPayloadRecord, [
          'actorInfo',
          'actor_info',
          'actor',
          'initiator',
          'initiatorInfo',
          'initiator_info',
        ])
      : null,
  );
  pushUniqueRecord(
    candidates,
    contextPayloadRecord
      ? getRecordField(contextPayloadRecord, [
          'actorInfo',
          'actor_info',
          'actor',
          'initiator',
          'initiatorInfo',
          'initiator_info',
        ])
      : null,
  );

  return candidates;
};

const parseTargetCommentId = (
  record: UnknownRecord,
  fallbackTargetCommentId: string | null = null,
): string | null => {
  const candidates = collectCommentTargetCandidates(record);
  return (
    getStringFieldFromCandidates(candidates, ['commentId', 'comment_id', 'commentID']) ??
    fallbackTargetCommentId
  );
};

const parseTargetReplyToId = (
  record: UnknownRecord,
  fallbackTargetReplyToId: string | null = null,
): string | null => {
  const candidates = collectCommentTargetCandidates(record);
  return (
    getStringFieldFromCandidates(candidates, [
      'replyTo',
      'reply_to',
      'parentCommentId',
      'parent_comment_id',
    ]) ?? fallbackTargetReplyToId
  );
};

const parseActorName = (record: UnknownRecord, fallbackActorName: string | null = null): string | null => {
  const candidates = collectActorCandidates(record);
  return (
    getStringFieldFromCandidates(candidates, [
      'full_name',
      'fullName',
      'name',
      'display_name',
      'displayName',
      'username',
      'email',
    ]) ?? fallbackActorName
  );
};

const parseActorInitials = (
  record: UnknownRecord,
  actorName: string | null,
  fallbackActorInitials: string | null = null,
): string | null => {
  if (hasAnyField(record, ['actorInitials', 'actor_initials'])) {
    return (
      normalizeActorInitials(toStringValue(getField(record, ['actorInitials', 'actor_initials']))) ??
      fallbackActorInitials
    );
  }

  const candidates = collectActorCandidates(record);
  const explicitInitials = normalizeActorInitials(
    getStringFieldFromCandidates(candidates, ['initials', 'actorInitials', 'actor_initials']),
  );
  if (explicitInitials) {
    return explicitInitials;
  }

  return normalizeActorInitials(actorName) ?? fallbackActorInitials;
};

const parseActorAvatarUrl = (
  record: UnknownRecord,
  fallbackActorAvatarUrl: string | null = null,
): string | null => {
  if (hasAnyField(record, ['actorAvatarUrl', 'actor_avatar_url'])) {
    return (
      normalizeNotificationActorAvatarUrl(
        toStringValue(getField(record, ['actorAvatarUrl', 'actor_avatar_url'])),
      ) ?? fallbackActorAvatarUrl
    );
  }

  if (hasAnyField(record, ['avatarUrl', 'avatar_url'])) {
    return (
      normalizeNotificationActorAvatarUrl(toStringValue(getField(record, ['avatarUrl', 'avatar_url']))) ??
      fallbackActorAvatarUrl
    );
  }

  const candidates = collectActorCandidates(record);
  const actorAvatarUrl = getStringFieldFromCandidates(candidates, [
    'image_url',
    'imageUrl',
    'avatar_url',
    'avatarUrl',
    'avatar',
    'photo_url',
    'photoUrl',
  ]);

  return normalizeNotificationActorAvatarUrl(actorAvatarUrl) ?? fallbackActorAvatarUrl;
};

const toTimestamp = (value: string | null): number => {
  if (!value) {
    return 0;
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const getPrioritySortValue = (priority: number | null): number => {
  return priority === null ? Number.POSITIVE_INFINITY : priority;
};

const compareNotificationEntities = (a: NotificationEntity, b: NotificationEntity): number => {
  const priorityDiff = getPrioritySortValue(a.priority) - getPrioritySortValue(b.priority);
  if (priorityDiff !== 0) {
    return priorityDiff;
  }

  const activityDiff = toTimestamp(getNotificationActivityAt(b)) - toTimestamp(getNotificationActivityAt(a));
  if (activityDiff !== 0) {
    return activityDiff;
  }

  const createdDiff = toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
  if (createdDiff !== 0) {
    return createdDiff;
  }

  return a.id.localeCompare(b.id);
};

export const isNotificationHiddenStatus = (status: NotificationStatus): boolean => {
  return status === 'archived' || status === 'cleared';
};

export const getNotificationActivityAt = (notification: NotificationEntity): string => {
  return notification.updatedAt ?? notification.createdAt;
};

export const sortNotificationEntities = (items: NotificationEntity[]): NotificationEntity[] => {
  return [...items].sort(compareNotificationEntities);
};

const getPriorityValue = (rawValue: unknown, fallback: number | null): number | null => {
  if (rawValue === null) {
    return null;
  }

  return toNumberValue(rawValue) ?? fallback;
};

const getUpdatedAtValue = (rawValue: unknown, fallback: string | null): string | null => {
  if (rawValue === null) {
    return null;
  }

  return normalizeDateString(rawValue) ?? fallback;
};

const normalizeListAggregateCount = (value: number): number => {
  return Math.max(1, Math.trunc(value));
};

const adaptNotificationDto = (dto: NotificationPublicDTO, index = 0): NotificationEntity => {
  const dtoAsRecord = dto as unknown as UnknownRecord;
  const adaptedNotification = adaptNotificationEntity(dtoAsRecord, index);

  if (adaptedNotification) {
    return adaptedNotification;
  }

  return {
    id: `notification-${index}`,
    eventKey: null,
    updatedFields: [],
    type: 'info',
    priority: null,
    status: 'unread',
    title: `Notification ${index + 1}`,
    body: '',
    aggregateCount: 1,
    createdAt: toNowIso(),
    updatedAt: null,
    contextUrl: null,
    targetCommentId: null,
    targetReplyToId: null,
    actorName: null,
    actorInitials: null,
    actorAvatarUrl: null,
  };
};

export const extractNotificationEntityId = (value: unknown): string | null => {
  if (!isRecord(value)) {
    return null;
  }

  return toStringValue(getField(value, ['id', 'notification_id']));
};

const buildNotificationMergeSeed = (item: NotificationEntity): UnknownRecord => {
  return { ...item };
};

export const adaptNotificationEntity = (
  value: unknown,
  index = 0,
  fallback?: NotificationEntity,
): NotificationEntity | null => {
  if (!isRecord(value)) {
    return null;
  }

  const id =
    toStringValue(getField(value, ['id', 'notification_id'])) ?? fallback?.id ?? `notification-${index}`;
  const eventKey = parseEventKey(value, fallback?.eventKey ?? null);
  const updatedFields = parseUpdatedFields(value, fallback?.updatedFields ?? []);
  const type =
    normalizeNotificationType(getField(value, ['type', 'notification_type'])) ?? fallback?.type ?? 'info';
  const status =
    normalizeNotificationStatus(getField(value, ['status', 'notification_status'])) ??
    fallback?.status ??
    'unread';
  const priority = getPriorityValue(getField(value, ['priority']), fallback?.priority ?? null);
  const title =
    toStringValue(getField(value, ['title', 'name', 'subject'])) ??
    fallback?.title ??
    `Notification ${index + 1}`;
  const body = normalizeNotificationBody(
    toStringValue(getField(value, ['body', 'message', 'text'])) ?? fallback?.body ?? '',
  );
  const aggregateCount =
    toCounterValue(getField(value, ['aggregateCount', 'aggregate_count', 'count'])) ??
    fallback?.aggregateCount ??
    1;
  const createdAt =
    normalizeDateString(getField(value, ['createdAt', 'created_at', 'created'])) ??
    fallback?.createdAt ??
    toNowIso();
  const updatedAt = getUpdatedAtValue(
    getField(value, ['updatedAt', 'updated_at', 'updated']),
    fallback?.updatedAt ?? null,
  );
  const contextUrl = parseContextUrl(value, fallback?.contextUrl ?? null);
  const targetCommentId = parseTargetCommentId(value, fallback?.targetCommentId ?? null);
  const targetReplyToId = parseTargetReplyToId(value, fallback?.targetReplyToId ?? null);
  const actorName = parseActorName(value, fallback?.actorName ?? null);
  const actorInitials = parseActorInitials(value, actorName, fallback?.actorInitials ?? null);
  const actorAvatarUrl = parseActorAvatarUrl(value, fallback?.actorAvatarUrl ?? null);

  return {
    id,
    eventKey,
    updatedFields,
    type,
    priority,
    status,
    title,
    body,
    aggregateCount,
    createdAt,
    updatedAt,
    contextUrl,
    targetCommentId,
    targetReplyToId,
    actorName,
    actorInitials,
    actorAvatarUrl,
  };
};

export const mergeNotificationEntityWithPayload = (
  currentItem: NotificationEntity,
  payload: unknown,
): NotificationEntity => {
  if (!isRecord(payload)) {
    return currentItem;
  }

  const mergedCandidate: UnknownRecord = {
    ...buildNotificationMergeSeed(currentItem),
    ...payload,
  };
  const merged = adaptNotificationEntity(mergedCandidate, 0, currentItem);
  if (!merged || merged.id !== currentItem.id) {
    return currentItem;
  }

  return merged;
};

export const adaptNotificationsListResponse = (
  payload: NotificationListResponseDTO,
): NotificationsListResult => {
  const items = sortNotificationEntities(
    payload.items.map((item, index) => adaptNotificationDto(item, index)),
  );

  return {
    items,
    nextCursor: payload.nextCursor ?? null,
  };
};

export const groupNotificationEntities = (items: NotificationEntity[]): NotificationGroupsData => {
  const groups = items.reduce<NotificationGroupsData>(
    (acc, notification) => {
      if (isNotificationHiddenStatus(notification.status)) {
        return acc;
      }

      if (notification.type === 'system') {
        acc.system.push(notification);
        return acc;
      }

      if (notification.type === 'info') {
        acc.info.push(notification);
        return acc;
      }

      acc.important.push(notification);
      return acc;
    },
    {
      important: [],
      system: [],
      info: [],
    },
  );

  return {
    important: sortNotificationEntities(groups.important),
    system: sortNotificationEntities(groups.system),
    info: sortNotificationEntities(groups.info),
  };
};

export const mergeNotificationEntities = (
  currentItems: NotificationEntity[],
  nextItems: NotificationEntity[],
): NotificationEntity[] => {
  const itemsById = new Map<string, NotificationEntity>();

  currentItems.forEach((item) => {
    itemsById.set(item.id, item);
  });

  nextItems.forEach((item) => {
    itemsById.set(item.id, item);
  });

  return sortNotificationEntities(Array.from(itemsById.values()));
};

export const upsertNotificationEntity = (
  currentItems: NotificationEntity[],
  notification: NotificationEntity,
): NotificationEntity[] => {
  if (isNotificationHiddenStatus(notification.status)) {
    return currentItems.filter((item) => item.id !== notification.id);
  }

  return sortNotificationEntities([
    ...currentItems.filter((item) => item.id !== notification.id),
    notification,
  ]);
};
