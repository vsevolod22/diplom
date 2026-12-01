import Folder from '@/assets/icons/Folder.svg?react';
import Internet from '@/assets/icons/Internet.svg?react';
import Lock from '@/assets/icons/Lock.svg?react';
import MessagePoints from '@/assets/icons/MessagePoints.svg?react';
import Users from '@/assets/icons/Users.svg?react';
import UserSuccess from '@/assets/icons/UserSuccess.svg?react';
import type { ComponentType, SVGProps } from 'react';

import { getUserRoleLabel } from '@/shared/utils/roles';
import type {
  CompanyMember,
  CompanyMemberId,
  CompanyRole,
  CompanyRolePermissionIcon,
} from '../types/company';

const rolePermissionIconMap: Record<CompanyRolePermissionIcon, ComponentType<SVGProps<SVGSVGElement>>> = {
  calendar: Users,
  projects: Folder,
  messages: MessagePoints,
  access: Lock,
  users: UserSuccess,
  integrations: Internet,
};

/**
 * Преобразует участников компании в карточки пользователей для экрана.
 * @param members Список участников компании.
 * @param params Контекст текущего пользователя и обработчики действий.
 * @returns Массив карточек пользователей.
 */
export const mapCompanyMembersToUserCards = (
  members: CompanyMember[],
  params: {
    currentUserId?: string | null;
    onEdit?: (memberId: CompanyMemberId) => void;
    onDelete?: (memberId: CompanyMemberId) => void;
  } = {},
) =>
  members.map((member) => ({
    id: member.id,
    full_name: member.full_name,
    email: member.email,
    spec: member.spec,
    role: getUserRoleLabel(member.role),
    image_url: member.image_url,
    onEdit: params.onEdit ? () => params.onEdit?.(member.id) : undefined,
    onDelete:
      params.onDelete && member.id !== params.currentUserId
        ? () => params.onDelete?.(member.id)
        : undefined,
  }));

/**
 * Преобразует роли компании в карточки ролей для экрана.
 * @param roles Список ролей компании.
 * @returns Массив карточек ролей с готовыми иконками.
 */
export const mapCompanyRolesToRoleCards = (roles: CompanyRole[]) =>
  roles.map((role) => ({
    id: role.id,
    title: role.title,
    permissions: role.permissions.map((permission) => ({
      ...permission,
      icon: rolePermissionIconMap[permission.icon],
    })),
  }));
