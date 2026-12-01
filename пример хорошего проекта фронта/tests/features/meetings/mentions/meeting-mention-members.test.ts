import { buildMeetingMentionContext } from '../../../../src/features/meetings/mentions/model/mappers/meeting-mention-members';

describe('meeting mention members mapper', () => {
  it('normalizes weak meeting members payload into mention candidates', () => {
    const context = buildMeetingMentionContext([
      {
        id: 'user-1',
        full_name: 'Иван Петров',
        email: 'ivan@example.com',
        image_s3k: 'https://cdn.example.com/avatar-1.png',
      },
      {
        user_id: 'user-2',
        user: {
          full_name: 'Мария Смирнова',
          email: 'maria@example.com',
          image_url: 'https://cdn.example.com/avatar-2.png',
        },
      },
      {
        user_id: 'user-1',
        full_name: 'Дубликат',
      },
      '',
      'legacy-user-id',
    ]);

    expect(context.candidates).toEqual([
      {
        id: 'user-1',
        displayName: 'Иван Петров',
        email: 'ivan@example.com',
        avatarUrl: 'https://cdn.example.com/avatar-1.png',
      },
      {
        id: 'user-2',
        displayName: 'Мария Смирнова',
        email: 'maria@example.com',
        avatarUrl: 'https://cdn.example.com/avatar-2.png',
      },
      {
        id: 'legacy-user-id',
        displayName: 'legacy-user-id',
        email: null,
        avatarUrl: null,
      },
    ]);
    expect(context.directory.get('user-2')).toMatchObject({
      displayName: 'Мария Смирнова',
      email: 'maria@example.com',
    });
  });

  it('returns empty context when meeting members are absent', () => {
    expect(buildMeetingMentionContext(null)).toEqual({
      candidates: [],
      directory: new Map(),
    });
  });
});
