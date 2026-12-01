import type { AllRoles } from '@/shared/api/kubb/types';

export type UserRole = AllRoles;
export type ParticipantRole = UserRole | 'super_admin';
