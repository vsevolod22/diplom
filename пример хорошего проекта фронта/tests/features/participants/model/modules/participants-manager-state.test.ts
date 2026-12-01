jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  },
}));

import {
  buildParticipantFromSuggestion,
  buildProjectMemberById,
  PARTICIPANTS_MANAGER_COLUMNS_CONFIG,
} from '@/features/participants/model/modules/participants-manager-state';
import type {
  ParticipantMember,
  ParticipantSuggestion,
} from '@/features/participants/model/types';
import { getUserRoleLabel } from '@/shared/utils/roles';

const createSuggestion = (
  overrides: Partial<ParticipantSuggestion> & Pick<ParticipantSuggestion, 'id'>,
): ParticipantSuggestion => ({
  id: overrides.id,
  name: overrides.name ?? null,
  email: overrides.email ?? null,
  avatar: overrides.avatar ?? null,
});

describe('participants manager state modules', () => {
  it('builds index of project members by resolved id', () => {
    const members: ParticipantMember[] = [
      { user_id: 'member-1', full_name: 'Alice' },
      { uuid: 'member-2', full_name: 'Bob' },
    ];

    const index = buildProjectMemberById(members);

    expect(Array.from(index.keys())).toEqual(['member-1', 'member-2']);
    expect(index.get('member-2')).toMatchObject({ full_name: 'Bob' });
  });

  it('builds participant from project member source when available', () => {
    const candidate = createSuggestion({ id: 'member-1', name: 'Alice suggestion' });
    const projectMemberById = buildProjectMemberById([
      {
        user_id: 'member-1',
        full_name: 'Alice Project',
        email: 'alice@example.com',
        post: 'Designer',
        role: 'admin',
        access: 'can-edit',
      },
    ]);

    const participant = buildParticipantFromSuggestion({
      candidate,
      projectMemberById,
    });

    expect(participant).toMatchObject({
      id: 'member-1',
      name: 'Alice Project',
      email: 'alice@example.com',
      position: 'Designer',
      role: getUserRoleLabel('admin'),
      roleKey: 'admin',
      access: 'can-edit',
    });
  });

  it('builds participant from external suggestion source when project member is missing', () => {
    const participant = buildParticipantFromSuggestion({
      candidate: createSuggestion({
        id: 'member-9',
        name: 'External User',
        email: 'external@example.com',
      }),
      projectMemberById: new Map(),
      externalSuggestionSources: new Map([
        [
          'member-9',
          {
            spec: 'QA',
            role: 'super_admin',
          },
        ],
      ]),
    });

    expect(participant).toMatchObject({
      id: 'member-9',
      name: 'External User',
      email: 'external@example.com',
      position: 'QA',
      role: getUserRoleLabel('super_admin'),
      roleKey: 'super_admin',
      access: null,
    });
  });

  it('keeps default participants columns config centralized in module', () => {
    expect(PARTICIPANTS_MANAGER_COLUMNS_CONFIG).toEqual({
      position: { label: 'Должность' },
      role: { label: 'Роль' },
    });
  });
});
