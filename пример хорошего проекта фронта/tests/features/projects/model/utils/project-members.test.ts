import {
  buildParticipantSuggestions,
  ensureProjectMemberId,
  mapProjectMemberToSuggestion,
  resolveProjectMemberUserId,
  toComparableProjectMemberId,
  toProjectMembers,
} from '@/features/projects/model/utils/project-members';

describe('project members utils', () => {
  it('normalizes mixed payload to project members', () => {
    const members = toProjectMembers([null, 'user', 10, { id: 'u-1', role: 'admin' }, { user_id: 'u-2' }]);

    expect(members).toHaveLength(2);
    expect(members[0]?.id).toBe('u-1');
    expect(members[1]?.user_id).toBe('u-2');
  });

  it('converts ids to comparable string values', () => {
    expect(toComparableProjectMemberId(' user-1 ')).toBe('user-1');
    expect(toComparableProjectMemberId(42)).toBe('42');
    expect(toComparableProjectMemberId(null)).toBeNull();
  });

  it('resolves user id from project member variants', () => {
    expect(resolveProjectMemberUserId({ user_id: 'user-main', id: 'user-fallback' })).toBe('user-main');
    expect(resolveProjectMemberUserId({ id: 100 })).toBe('100');
    expect(resolveProjectMemberUserId({ userId: 'legacy-user' })).toBe('legacy-user');
    expect(resolveProjectMemberUserId(null)).toBeNull();
  });

  it('keeps fallback prefix for generated member ids', () => {
    const generatedId = ensureProjectMemberId(undefined, 'participant');
    expect(generatedId.startsWith('participant-')).toBe(true);
  });

  it('maps a project member to a participant suggestion', () => {
    const suggestion = mapProjectMemberToSuggestion(
      {
        user_id: 'member-7',
        full_name: '  Alice Doe  ',
        email: 'alice@example.com',
        image_url: 'https://cdn.test/avatar.png',
      },
      'Fallback',
    );

    expect(suggestion).toEqual({
      id: 'member-7',
      name: 'Alice Doe',
      email: 'alice@example.com',
      avatar: 'https://cdn.test/avatar.png',
    });
  });

  it('builds suggestions list and source map from unknown payload', () => {
    const { suggestionPool, suggestionSourcesById } = buildParticipantSuggestions(
      [
        { id: 'creator-1', full_name: 'Creator' },
        { user_id: 'member-2', email: 'member@example.com' },
      ],
      'Unknown user',
    );

    expect(suggestionPool.map((item) => item.id)).toEqual(['creator-1', 'member-2']);
    expect(suggestionSourcesById.get('creator-1')?.full_name).toBe('Creator');
    expect(suggestionSourcesById.get('member-2')?.email).toBe('member@example.com');
  });
});
