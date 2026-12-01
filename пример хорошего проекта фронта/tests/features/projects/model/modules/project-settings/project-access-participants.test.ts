import {
  mapProjectMembersToParticipants,
  resolvePendingDeleteDisplayName,
} from '@/features/projects/model/modules/project-settings/project-access-participants';

describe('project-access-participants helpers', () => {
  const normalizeRoleKey = (role: string | null | undefined) => {
    if (role === 'admin' || role === 'super_admin' || role === 'user') {
      return role;
    }
    return null;
  };
  const resolveRoleLabel = (roleKey: string) => `role:${roleKey}`;

  it('maps normalized project members into ParticipantsManager contract', () => {
    const participants = mapProjectMembersToParticipants(
      [
        {
          user_id: 'creator-1',
          full_name: 'Creator Name',
          email: 'creator@example.com',
          is_creator: true,
          post: 'Team Lead',
          access: 'admin',
        },
        {
          id: 'member-2',
          name: 'Member Name',
          role: 'admin',
          spec: 'Designer',
        },
      ],
      'Unknown',
      normalizeRoleKey,
      resolveRoleLabel,
    );

    expect(participants).toEqual([
      {
        id: 'creator-1',
        name: 'Creator Name',
        email: 'creator@example.com',
        avatar: null,
        position: 'Team Lead',
        role: 'super_admin',
        roleKey: 'super_admin',
        access: 'admin',
      },
      {
        id: 'member-2',
        name: 'Member Name',
        email: null,
        avatar: null,
        position: 'Designer',
        role: 'role:admin',
        roleKey: 'admin',
        access: null,
      },
    ]);
  });

  it('resolves pending delete displayName with fallback chain', () => {
    expect(
      resolvePendingDeleteDisplayName(
        {
          displayName: 'Current',
        },
        {
          displayName: 'Last',
        },
        'Unknown',
      ),
    ).toBe('Current');

    expect(resolvePendingDeleteDisplayName(null, { displayName: 'Last' }, 'Unknown')).toBe('Last');
    expect(resolvePendingDeleteDisplayName(null, null, 'Unknown')).toBe('Unknown');
  });
});
