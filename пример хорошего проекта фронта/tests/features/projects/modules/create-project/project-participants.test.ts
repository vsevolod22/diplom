import {
  buildParticipantSuggestions,
  mapProjectMemberToSuggestion,
  toProjectMembers,
} from '@/features/projects/modules/create-project/project-participants';

describe('TASK-027 create-project participants typing', () => {
  it('normalizes unknown payload into typed project members list', () => {
    const normalized = toProjectMembers([
      null,
      'user',
      42,
      { id: 'member-1', email: 'member@example.com' },
      ['nested'],
      { user_id: 'member-2', role: 'admin' },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized[0]?.id).toBe('member-1');
    expect(normalized[1]?.user_id).toBe('member-2');
  });

  it('maps project member source to participant suggestion without any-casts', () => {
    const suggestion = mapProjectMemberToSuggestion(
      {
        user_id: 'member-7',
        full_name: '  Alice Doe  ',
        email: 'alice@example.com',
        image_url: 'https://cdn.test/avatar.png',
      },
      'Fallback name',
    );

    expect(suggestion).toEqual({
      id: 'member-7',
      name: 'Alice Doe',
      email: 'alice@example.com',
      avatar: 'https://cdn.test/avatar.png',
    });
  });

  it('builds suggestion pool and source map for participant selection', () => {
    const { suggestionPool, suggestionSourcesById } = buildParticipantSuggestions(
      [
        {
          id: 'creator-id',
          email: 'creator@example.com',
          role: 'super_admin',
          spec: 'CTO',
        },
        {
          user_id: 'member-2',
          full_name: 'Bob',
          email: 'bob@example.com',
          role: 'member',
        },
      ],
      'Unknown user',
    );

    expect(suggestionPool.map((suggestion) => suggestion.id)).toEqual(['creator-id', 'member-2']);
    expect(suggestionSourcesById.get('creator-id')?.spec).toBe('CTO');
    expect(suggestionSourcesById.get('member-2')?.email).toBe('bob@example.com');
  });
});
