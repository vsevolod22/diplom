import type { CompanyMemberId } from '../types/company';

interface CompanyUserContextLike {
  id?: string | null;
  role?: string | null;
}

interface ResolveCompanyMembersAccessParams {
  user?: CompanyUserContextLike | null;
  onEdit?: (memberId: CompanyMemberId) => void;
  onDelete?: (memberId: CompanyMemberId) => void;
}

/**
 * Определяет роль текущего пользователя и его доступ к управлению участниками.
 * @param params Текущий пользователь и обработчики действий.
 * @returns Итоговую роль и флаг доступа к управлению участниками.
 */
export const resolveCompanyMembersAccess = ({
  user,
  onEdit,
  onDelete,
}: ResolveCompanyMembersAccessParams) => {
  const currentRole = user?.role ?? null;
  const effectiveRole = currentRole ?? undefined;
  const canManageMembers = effectiveRole === 'admin';

  return {
    effectiveRole,
    canManageMembers,
    handlers: canManageMembers ? { onEdit, onDelete } : undefined,
  };
};
