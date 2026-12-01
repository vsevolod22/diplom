import {
  findProjectMemberByUserId,
  resolveHasElevatedProjectRole,
  resolveIsProjectCreator,
  resolveIsProjectParticipantRemovalDisabled,
  resolveProjectMemberRole,
} from '../../../../../../src/features/projects/model/modules/project-settings/project-settings-access';

describe('project-settings-access helpers', () => {
  it('finds current project member by normalized user id across legacy fields', () => {
    const members = [
      { id: 'legacy-id', role: 'user' },
      { user_id: 42, role: 'admin' },
      { userId: 'current-user', role: 'super_admin', is_creator: true },
    ];

    expect(findProjectMemberByUserId(members, '42')).toEqual({ user_id: 42, role: 'admin' });
    expect(findProjectMemberByUserId(members, 'current-user')).toEqual({
      userId: 'current-user',
      role: 'super_admin',
      is_creator: true,
    });
    expect(findProjectMemberByUserId(members, null)).toBeNull();
  });

  it('returns normalized role label from project member', () => {
    expect(resolveProjectMemberRole({ role: ' admin ' })).toBe('admin');
    expect(resolveProjectMemberRole({ role: 'super_admin' })).toBe('super_admin');
    expect(resolveProjectMemberRole({ role: null })).toBeNull();
    expect(resolveProjectMemberRole(undefined)).toBeNull();
  });

  it('detects elevated project roles for participant management', () => {
    expect(resolveHasElevatedProjectRole('admin')).toBe(true);
    expect(resolveHasElevatedProjectRole('super_admin')).toBe(true);
    expect(resolveHasElevatedProjectRole('user')).toBe(false);
    expect(resolveHasElevatedProjectRole(null)).toBe(false);
  });

  it('resolves creator permissions from both member flag and creator id fallback', () => {
    expect(
      resolveIsProjectCreator({
        currentUserId: 'user-1',
        creatorId: 'creator-1',
        currentMember: { user_id: 'user-1', is_creator: true },
      }),
    ).toBe(true);

    expect(
      resolveIsProjectCreator({
        currentUserId: 42,
        creatorId: '42',
        currentMember: null,
      }),
    ).toBe(true);

    expect(
      resolveIsProjectCreator({
        currentUserId: 'user-2',
        creatorId: 'creator-1',
        currentMember: { user_id: 'user-2', is_creator: false },
      }),
    ).toBe(false);
  });

  it('forbids removing the creator and the current user', () => {
    expect(
      resolveIsProjectParticipantRemovalDisabled({
        participantId: 'creator-1',
        creatorId: 'creator-1',
        currentUserId: 'admin-1',
        canManageParticipants: true,
      }),
    ).toBe(true);

    expect(
      resolveIsProjectParticipantRemovalDisabled({
        participantId: 'admin-1',
        creatorId: 'creator-1',
        currentUserId: 'admin-1',
        canManageParticipants: true,
      }),
    ).toBe(true);

    expect(
      resolveIsProjectParticipantRemovalDisabled({
        participantId: 'user-1',
        creatorId: 'creator-1',
        currentUserId: 'admin-1',
        canManageParticipants: true,
      }),
    ).toBe(false);
  });
});
