import type { ProjectStatus as KubbProjectStatus } from '@/shared/api/kubb/types';

export type ProjectStatus = KubbProjectStatus;

// Tab types for filtering projects
export type ProjectTab = 'new' | 'all' | 'archive';

// Team member interface
export interface TeamMember {
  id: string;
  name: string;
  avatar?: string | null;
}

// Team member with role and access
export interface ProjectTeamMember {
  id: string;
  name: string;
  avatar?: string;
  role: string;
  access: 'can_view' | 'can_edit' | 'admin';
}

// Project interface
export interface Project {
  id: string;
  title: string;
  status: ProjectStatus;
  createdAt: string;
  teamMembers: TeamMember[];
  additionalMembersCount?: number;
}
