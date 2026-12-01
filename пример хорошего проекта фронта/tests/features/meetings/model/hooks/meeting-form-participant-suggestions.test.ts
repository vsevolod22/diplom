import {
  buildMeetingParticipantSuggestions,
  mapMeetingSuggestionSourceToSuggestion,
} from '@/features/meetings/form/meeting-form-participant-suggestions';

describe('TASK-028 meeting form suggestion sources typing', () => {
  it('maps source with uuid id to participant suggestion', () => {
    const suggestion = mapMeetingSuggestionSourceToSuggestion(
      {
        id: '11111111-1111-4111-8111-111111111111',
        full_name: 'Alice Cooper',
        email: 'alice@example.com',
        image_url: 'https://cdn.test/alice.png',
      },
      'Unknown participant',
    );

    expect(suggestion).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Alice Cooper',
      email: 'alice@example.com',
      avatar: 'https://cdn.test/alice.png',
    });
  });

  it('returns null when source does not have uuid-like identifier', () => {
    const suggestion = mapMeetingSuggestionSourceToSuggestion(
      {
        id: '15',
        user_id: 'user-25',
        email: 'participant@example.com',
      },
      'Unknown participant',
    );

    expect(suggestion).toBeNull();
  });

  it('builds typed source map that preserves domain fields for add-participant flow', () => {
    const { suggestionPool, suggestionSourcesById } = buildMeetingParticipantSuggestions(
      [
        {
          user_id: '22222222-2222-4222-8222-222222222222',
          email: 'manager@example.com',
          role: 'admin',
          spec: 'Engineering Manager',
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          full_name: 'Bob',
          email: 'bob@example.com',
          role: 'user',
        },
      ],
      'Unknown participant',
    );

    expect(suggestionPool.map((suggestion) => suggestion.id)).toEqual([
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
    ]);
    expect(suggestionSourcesById.get('22222222-2222-4222-8222-222222222222')?.spec).toBe('Engineering Manager');
    expect(suggestionSourcesById.get('33333333-3333-4333-8333-333333333333')?.role).toBe('user');
  });
});
