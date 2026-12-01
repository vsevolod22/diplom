import { sanitizeAvatar } from '@/shared/utils/sanitizeAvatar/sanitizeAvatar';

import type {
  MeetingMentionCandidate,
  MeetingMentionContext,
  MeetingMentionDirectory,
} from '../types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizeString = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const normalizeId = (value: unknown): string | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return normalizeString(value);
};

//! DANGER OPENAPI НЕ ПОЛНАЯ.
//! `MeetingDTO.members` в Kubb приходит как `object[] | string[] | null`,
//! поэтому нормализуем участников встречи вручную до клиентского контракта упоминаний.
const mapMeetingMemberToMentionCandidate = (member: unknown): MeetingMentionCandidate | null => {
  if (typeof member === 'string') {
    const id = normalizeId(member);
    if (!id) {
      return null;
    }

    return {
      id,
      displayName: member.trim(),
      email: null,
      avatarUrl: null,
    };
  }

  if (!isRecord(member)) {
    return null;
  }

  const id =
    [
      member.user_id,
      member.userId,
      member.id,
      member.uuid,
      member.email,
      isRecord(member.user) ? member.user.id : null,
      isRecord(member.user) ? member.user.user_id : null,
      isRecord(member.user) ? member.user.email : null,
    ]
      .map(normalizeId)
      .find((value): value is string => Boolean(value)) ?? null;

  if (!id) {
    return null;
  }

  const nestedUser = isRecord(member.user) ? member.user : null;
  const email =
    [member.email, nestedUser?.email].map(normalizeString).find((value): value is string => Boolean(value)) ??
    null;
  const displayName =
    [
      member.full_name,
      member.fullName,
      member.name,
      nestedUser?.full_name,
      nestedUser?.fullName,
      nestedUser?.name,
      email,
    ]
      .map(normalizeString)
      .find((value): value is string => Boolean(value)) ?? null;

  if (!displayName) {
    return null;
  }

  return {
    id,
    displayName,
    email,
    avatarUrl: sanitizeAvatar(
      member.image_url ??
        member.image_s3k ??
        member.avatar ??
        nestedUser?.image_url ??
        nestedUser?.image_s3k ??
        nestedUser?.avatar,
    ),
  };
};

const buildMeetingMentionDirectory = (
  candidates: MeetingMentionCandidate[],
): MeetingMentionDirectory => {
  const directory: MeetingMentionDirectory = new Map();
  for (const candidate of candidates) {
    if (!directory.has(candidate.id)) {
      directory.set(candidate.id, candidate);
    }
  }
  return directory;
};

export const buildMeetingMentionContext = (
  members: unknown[] | string[] | null | undefined,
  options?: {
    excludedIds?: Array<string | null | undefined>;
  },
): MeetingMentionContext => {
  if (!Array.isArray(members)) {
    return {
      candidates: [],
      directory: new Map(),
    };
  }

  const candidates: MeetingMentionCandidate[] = [];
  const seenIds = new Set<string>();
  const excludedIds = new Set(
    (options?.excludedIds ?? []).map(normalizeId).filter((value): value is string => Boolean(value)),
  );

  for (const member of members) {
    const candidate = mapMeetingMemberToMentionCandidate(member);
    if (!candidate || seenIds.has(candidate.id) || excludedIds.has(candidate.id)) {
      continue;
    }

    seenIds.add(candidate.id);
    candidates.push(candidate);
  }

  return {
    candidates,
    directory: buildMeetingMentionDirectory(candidates),
  };
};
