import { sanitizeAvatar } from '@/shared/utils';

import type { ParticipantRoleKey } from '../types';

const KNOWN_PARTICIPANT_ROLE_KEYS = ['super_admin', 'admin', 'user'] as const;

export const normalizeParticipantString = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmedValue = value.trim();
  return trimmedValue.length > 0 ? trimmedValue : null;
};

export const normalizeParticipantBoolean = (value: unknown): boolean | null => {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    if (value === 1) {
      return true;
    }

    if (value === 0) {
      return false;
    }

    return null;
  }

  const normalizedValue = normalizeParticipantString(value)?.toLowerCase();
  if (!normalizedValue) {
    return null;
  }

  if (['1', 'true', 'yes', 'y', 'on'].includes(normalizedValue)) {
    return true;
  }

  if (['0', 'false', 'no', 'n', 'off'].includes(normalizedValue)) {
    return false;
  }

  return null;
};

export const normalizeParticipantIdentifier = (value: unknown): string | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return normalizeParticipantString(value);
};

export const sanitizeParticipantAvatar = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  return sanitizeAvatar(value) ?? null;
};

export const buildStableParticipantFallbackId = (
  parts: readonly unknown[],
  prefix = 'participant-member',
): string => {
  const normalizedParts = parts
    .map((part) => normalizeParticipantString(part)?.toLowerCase() ?? null)
    .filter((part): part is string => part !== null);

  return `${prefix}-${encodeURIComponent(normalizedParts.join('|') || 'unknown')}`;
};

export const normalizeParticipantRoleKey = (value: unknown): ParticipantRoleKey | null => {
  const normalizedValue = normalizeParticipantString(value) as ParticipantRoleKey | null;
  if (!normalizedValue) {
    return null;
  }

  return KNOWN_PARTICIPANT_ROLE_KEYS.includes(normalizedValue) ? normalizedValue : null;
};
