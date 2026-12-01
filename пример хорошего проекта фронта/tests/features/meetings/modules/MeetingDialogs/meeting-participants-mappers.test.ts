import {
  mapApiParticipant,
  mapCompanyUserToSuggestion,
  mapProjectUserToParticipant,
} from '@/features/meetings/members/meeting-participants-mappers';

describe('meeting participants mappers', () => {
  it('maps API participant with normalized avatar and spec fallback', () => {
    const mapped = mapApiParticipant(
      {
        user_id: 42,
        full_name: ' Alice ',
        email: 'alice@example.com',
        avatar: 'https:/cdn/avatar.png',
        spec: 'Frontend Engineer',
        role: 'admin',
      },
      0,
    );

    expect(mapped).toEqual({
      id: '42',
      name: 'Alice',
      email: 'alice@example.com',
      avatar: 'https://cdn/avatar.png',
      position: 'Frontend Engineer',
      role: 'admin',
      roleKey: 'admin',
      isCreator: false,
      access: null,
    });
  });

  it('falls back to generated id and marks creator as super admin', () => {
    const mapped = mapApiParticipant(
      {
        name: 'Guest',
        user: {
          spec: 'QA',
          is_creator: true,
          role: 'user',
        },
      },
      2,
    );

    expect(mapped).toEqual({
      id: 'meeting-user-2',
      name: 'Guest',
      email: null,
      avatar: null,
      position: 'QA',
      role: 'super_admin',
      roleKey: 'super_admin',
      isCreator: true,
      access: null,
    });
  });

  it('maps project user to participant and filters invalid payloads', () => {
    expect(mapProjectUserToParticipant(null, 0)).toBeNull();

    const mapped = mapProjectUserToParticipant(
      {
        userId: 7,
        full_name: ' Bob ',
        email: 'bob@example.com',
        image_url: 'https:/cdn/bob.png',
        post: 'Tech Lead',
        role_name: 'editor',
      },
      0,
    );

    expect(mapped).toEqual({
      id: '7',
      name: 'Bob',
      email: 'bob@example.com',
      avatar: 'https://cdn/bob.png',
      position: 'Tech Lead',
      role: 'editor',
      roleKey: 'editor',
      access: null,
      source: 'project',
    });
  });

  it('maps company user to suggestion only when identifier exists', () => {
    expect(mapCompanyUserToSuggestion({ name: 'No id' })).toBeNull();

    const mapped = mapCompanyUserToSuggestion({
      id: 123,
      name: ' Jane ',
      email: 'jane@example.com',
      avatar: 'https:/cdn/jane.png',
    });

    expect(mapped).toEqual({
      id: '123',
      name: 'Jane',
      email: 'jane@example.com',
      avatar: 'https://cdn/jane.png',
    });
  });
});
