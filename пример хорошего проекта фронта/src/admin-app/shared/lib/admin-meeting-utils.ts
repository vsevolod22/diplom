import type { MeetingDTO, MeetingListResponseDTO } from '@/shared/api/kubb/types';

export interface AdminMeetingAccess {
  companyId: string | null;
  role: string | null;
}

const toRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
};

const normalizeText = (value: unknown): string | null => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
};

export const getAdminMeetingItems = (payload: unknown): MeetingDTO[] => {
  if (Array.isArray(payload)) {
    return payload as MeetingDTO[];
  }

  if (payload && typeof payload === 'object') {
    const items = (payload as MeetingListResponseDTO).items;
    return Array.isArray(items) ? items : [];
  }

  return [];
};

export const normalizeAdminMeetingAccess = (payload: unknown): AdminMeetingAccess => {
  const record = toRecord(payload);

  if (!record) {
    return { companyId: null, role: null };
  }

  const role =
    normalizeText(record.role) ?? normalizeText(record.role_name) ?? normalizeText(record.roleName);
  const companyId = normalizeText(record.company_id) ?? normalizeText(record.companyId);

  return {
    companyId,
    role,
  };
};
