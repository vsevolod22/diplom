import type { Participant } from '@/features/participants';
import {
  buildCreateProjectPayload,
  resolveCreateProjectStepTitleKey,
  toProjectTeamMembers,
} from '@/features/projects/model/modules/create-project/create-project-submit';

describe('create-project-submit helpers', () => {
  it('resolves create dialog title key from step and loading state', () => {
    expect(resolveCreateProjectStepTitleKey({ currentStep: 'info', isCreatingProject: false })).toBe(
      'create.steps.project',
    );
    expect(resolveCreateProjectStepTitleKey({ currentStep: 'members', isCreatingProject: false })).toBe(
      'create.steps.members',
    );
    expect(resolveCreateProjectStepTitleKey({ currentStep: 'integrations', isCreatingProject: true })).toBe(
      'create.steps.meeting',
    );
  });

  it('maps participants to project team members with safe defaults', () => {
    const participants: Participant[] = [
      {
        id: 'user-1',
        name: 'Alex',
        email: 'alex@example.com',
        avatar: null,
        position: null,
        role: 'admin',
        access: 'admin',
      },
      {
        id: 'user-2',
        name: null,
        email: 'member@example.com',
        avatar: 'avatar-url',
        position: null,
        role: null,
        access: null,
      },
    ];

    expect(toProjectTeamMembers(participants, 'Fallback User')).toEqual([
      {
        id: 'user-1',
        name: 'Alex',
        avatar: undefined,
        role: 'admin',
        access: 'admin',
      },
      {
        id: 'user-2',
        name: 'member@example.com',
        avatar: 'avatar-url',
        role: 'member',
        access: 'can_view',
      },
    ]);
  });

  it('builds create-project payload from project info and prepared member ids', () => {
    const payload = buildCreateProjectPayload({
      companyId: 'company-1',
      members: ['creator-1', 'member-1', 'member-2'],
      projectInfo: {
        name: 'Platform Refactor',
        description: 'Internal decomposition',
        status: 'frozen',
      },
    });

    expect(payload).toEqual({
      title: 'Platform Refactor',
      desc: 'Internal decomposition',
      status: 'frozen',
      members: ['creator-1', 'member-1', 'member-2'],
      company_id: 'company-1',
    });
  });
});
