import type { CompanyDTO } from '@/shared/api/kubb/types';
import type { UserRole } from '@/shared/constants/roles';

// Идентификатор участника компании.
export type CompanyMemberId = CompanyDTO['id'];

// Доменная модель участника компании.
export interface CompanyMember {
  id: CompanyMemberId;
  full_name: string;
  email: string;
  spec: string;
  role: UserRole;
  image_url?: string;
  company_id: CompanyDTO['id'];
}

// Доменная модель компании.
export interface Company {
  id: CompanyDTO['id'];
  title: CompanyDTO['title'];
  desc: CompanyDTO['desc'];
  image_url?: string;
  is_delete: CompanyDTO['is_delete'];
  created_at: CompanyDTO['created_at'];
  creator_id: CompanyDTO['creator_id'];
  members: CompanyMember[];
}

// Иконки, которые могут использоваться для прав роли.
export type CompanyRolePermissionIcon =
  | 'calendar'
  | 'projects'
  | 'messages'
  | 'access'
  | 'users'
  | 'integrations';

// Описывает одно право внутри роли компании.
export interface CompanyRolePermission {
  icon: CompanyRolePermissionIcon;
  scope: string;
  description: string;
}

// Описывает роль компании и набор её прав.
export interface CompanyRole {
  id: string;
  title: string;
  permissions: CompanyRolePermission[];
}
