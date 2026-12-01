import {
  buildStableParticipantFallbackId,
  normalizeParticipantBoolean,
  normalizeParticipantIdentifier,
  normalizeParticipantString,
  sanitizeParticipantAvatar,
  type Participant,
  type ParticipantSuggestion,
} from '@/features/participants';
import type { AllRoles } from '@/shared/api/kubb/types';

const DEFAULT_ROLE: AllRoles = 'user';

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toRecord = (value: unknown): UnknownRecord | null => (isRecord(value) ? value : null);

const extractUserId = (user: UnknownRecord): string | null => {
  const candidate = [user.user_id, user.userId, user.id, user.uuid, user.email]
    .map(normalizeParticipantIdentifier)
    .find((value): value is string => Boolean(value));

  return candidate ?? null;
};

export const mapApiParticipant = (raw: unknown, index: number): Participant | null => {
  const candidate = toRecord(raw);
  if (!candidate) {
    return null;
  }

  const user = toRecord(candidate.user);
  const idCandidates = [
    candidate.user_id,
    candidate.userId,
    candidate.id,
    candidate.uuid,
    user?.id,
    user?.uuid,
    candidate.email,
    user?.email,
  ];
  const id =
    idCandidates.map(normalizeParticipantIdentifier).find((value): value is string => Boolean(value)) ??
    buildStableParticipantFallbackId(idCandidates, `meeting-user-${index}`);
  const nameCandidates = [
    candidate.full_name,
    candidate.name,
    user?.full_name,
    user?.name,
    candidate.email,
    user?.email,
  ];
  const name = nameCandidates
    .map(normalizeParticipantString)
    .find((value): value is string => Boolean(value));
  const email = [candidate.email, user?.email]
    .map(normalizeParticipantString)
    .find((value): value is string => Boolean(value));
  const avatar = sanitizeParticipantAvatar(
    candidate.avatar ?? candidate.image_url ?? user?.avatar ?? user?.image_url,
  );
  const position = normalizeParticipantString(
    candidate.position ?? user?.position ?? candidate.spec ?? user?.spec,
  );
  const isCreator = normalizeParticipantBoolean(candidate.is_creator ?? user?.is_creator) === true;
  const isInvited = normalizeParticipantBoolean(candidate.is_invited ?? user?.is_invited) === true;
  const normalizedRole = normalizeParticipantString(candidate.role ?? user?.role);
  const role = isCreator ? 'super_admin' : (normalizedRole ?? DEFAULT_ROLE);

  return {
    id,
    name: name ?? null,
    email: email ?? null,
    avatar,
    position: position ?? null,
    role,
    roleKey: role,
    isCreator,
    isInvited,
    access: null,
  };
};

export const mapProjectUserToParticipant = (raw: unknown, index: number): Participant | null => {
  const candidate = toRecord(raw);
  if (!candidate) {
    return null;
  }

  const id =
    extractUserId(candidate) ??
    buildStableParticipantFallbackId(
      [candidate.id, candidate.user_id, candidate.email],
      `project-user-${index}`,
    );
  const name = normalizeParticipantString(candidate.full_name ?? candidate.name ?? candidate.email);
  const email = normalizeParticipantString(candidate.email);
  const avatar = sanitizeParticipantAvatar(candidate.image_url ?? candidate.avatar);
  const position = normalizeParticipantString(candidate.post ?? candidate.position);
  const role = normalizeParticipantString(candidate.role ?? candidate.role_name);
  const isInvited = normalizeParticipantBoolean(candidate.is_invited ?? candidate.isInvited) === true;

  return {
    id,
    name: name ?? null,
    email: email ?? null,
    avatar,
    position: position ?? null,
    role: role ?? null,
    roleKey: role ?? null,
    isInvited,
    access: null,
    source: 'project',
  };
};

export const mapCompanyUserToSuggestion = (raw: unknown): ParticipantSuggestion | null => {
  const candidate = toRecord(raw);
  if (!candidate) {
    return null;
  }

  const id = extractUserId(candidate);
  if (!id) {
    return null;
  }

  return {
    id,
    name: normalizeParticipantString(candidate.full_name ?? candidate.name ?? candidate.email),
    email: normalizeParticipantString(candidate.email),
    avatar: sanitizeParticipantAvatar(candidate.image_url ?? candidate.avatar),
  };
};
