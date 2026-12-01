import type { Participant } from '@/features/participants';
import type { ProjectTeamMember } from '../types';

export type CreateProjectStep = 'info' | 'members' | 'integrations';

interface ResolveCreateProjectStepTitleKeyParams {
  currentStep: CreateProjectStep;
  isCreatingProject: boolean;
}

export const resolveCreateProjectStepTitleKey = ({
  currentStep,
  isCreatingProject,
}: ResolveCreateProjectStepTitleKeyParams): 'create.steps.meeting' | 'create.steps.project' | 'create.steps.members' => {
  if (isCreatingProject) {
    return 'create.steps.meeting';
  }

  return currentStep === 'info' ? 'create.steps.project' : 'create.steps.members';
};

export const toProjectTeamMembers = (participants: Participant[], fallbackName: string): ProjectTeamMember[] =>
  participants.map((participant) => ({
    id: participant.id,
    name: participant.name ?? participant.email ?? fallbackName,
    avatar: participant.avatar ?? undefined,
    role: participant.role ?? 'member',
    access: (participant.access as ProjectTeamMember['access']) ?? 'can_view',
  }));
