import type {
  AllRoles,
  CompanyMemberDTO,
  ProjectUserBaseDTO,
  ProjectUserDataDTO,
} from '@/shared/api/kubb/types';

export type ParticipantMember = CompanyMemberDTO | ProjectUserBaseDTO | ProjectUserDataDTO;

export type ParticipantRoleKey = AllRoles | 'super_admin';

export type ColumnKey = 'name' | 'position' | 'role';

type ParticipantColumnConfig = {
  label?: string;
};

export type ParticipantsColumnsConfig = Partial<Record<ColumnKey, ParticipantColumnConfig>>;

/** Используется в поиске участников и подсказках. */
export interface ParticipantSuggestion {
  id: string;
  name: string | null;
  email: string | null;
  avatar: string | null;
}

/** Полная сущность участника, отображающаяся в таблице. */
export interface Participant {
  id: string;
  name: string | null;
  email: string | null;
  avatar: string | null;
  position: string | null;
  role: string | null;
  roleKey?: string | null;
  isCreator?: boolean;
  isInvited?: boolean;
  access?: string | null;
  source?: 'project' | 'invited';
}
