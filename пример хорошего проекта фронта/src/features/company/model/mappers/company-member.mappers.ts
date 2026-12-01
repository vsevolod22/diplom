import type { CompanyDTO } from '@/shared/api/kubb/types';
import { sanitizeAvatar } from '@/shared/utils';
import type { Company, CompanyMember } from '../types/company';

// Преобразует один элемент ответа API в участника компании.
const mapRawMember = (
  input: NonNullable<NonNullable<CompanyDTO['members']>[number]>,
): CompanyMember | null => {
  if (!input || typeof input !== 'object') {
    return null;
  }

  const payload = input as Record<string, unknown>;
  const id = typeof payload.id === 'string' ? payload.id.trim() : '';
  const full_name = typeof payload.full_name === 'string' ? payload.full_name.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  const spec = typeof payload.spec === 'string' ? payload.spec.trim() : '';
  const company_id = typeof payload.company_id === 'string' ? payload.company_id.trim() : '';
  const role =
    typeof payload.role === 'string' && payload.role.trim()
      ? (payload.role.trim() as CompanyMember['role'])
      : 'user';

  if (!id || !full_name || !email || !company_id) {
    return null;
  }

  const imageUrl =
    typeof payload.image_url === 'string' || payload.image_url === null ? payload.image_url : undefined;

  return {
    id,
    full_name,
    email,
    spec,
    role,
    image_url: sanitizeAvatar(imageUrl) ?? undefined,
    company_id,
  };
};

/**
 * Преобразует массив участников из API в доменную модель без дублей.
 * @param members Список участников из DTO компании.
 * @returns Массив участников компании для интерфейса.
 */
export const mapCompanyMembers = (members: CompanyDTO['members']): CompanyMember[] => {
  const mapped: CompanyMember[] = [];
  const seen = new Set<string>();

  for (const member of members ?? []) {
    const domainMember = mapRawMember(member);
    if (!domainMember) {
      continue;
    }
    if (seen.has(domainMember.id)) {
      continue;
    }
    seen.add(domainMember.id);
    mapped.push(domainMember);
  }

  return mapped;
};

/**
 * Преобразует DTO компании в доменную модель.
 * @param payload Данные компании из API.
 * @returns Объект компании с подготовленным списком участников.
 */
export const mapCompanyDtoToCompany = (payload: CompanyDTO): Company => {
  return {
    id: payload.id,
    title: payload.title,
    desc: payload.desc,
    image_url: sanitizeAvatar(payload.image_url) ?? undefined,
    is_delete: payload.is_delete,
    created_at: payload.created_at,
    creator_id: payload.creator_id,
    members: mapCompanyMembers(payload.members),
  };
};
