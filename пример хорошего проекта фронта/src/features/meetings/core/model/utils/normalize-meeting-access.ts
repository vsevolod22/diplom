import { isRecord } from '@/shared/utils';

export type MeetingAccess = {
  role: string | null;
  companyId: string | null;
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

export const normalizeMeetingAccess = (payload: unknown): MeetingAccess => {
  if (!isRecord(payload) || Array.isArray(payload)) {
    return { role: null, companyId: null };
  }

  const role = normalizeText(payload.role) ?? normalizeText(payload.role_name) ?? normalizeText(payload.roleName);
  const companyId = normalizeText(payload.company_id) ?? normalizeText(payload.companyId);

  return { role, companyId };
};
