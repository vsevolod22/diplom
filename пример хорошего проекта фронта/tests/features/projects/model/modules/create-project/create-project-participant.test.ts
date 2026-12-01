import type { Participant } from '@/features/participants';
import {
  appendParticipantIfMissing,
  mapSuggestionToParticipant,
} from '@/features/projects/model/modules/create-project/create-project-participant';

describe('create-project-participant helpers', () => {
  const normalizeRoleKey = (role: string | null | undefined) => {
    if (role === 'admin' || role === 'super_admin' || role === 'user') {
      return role;
    }
    return null;
  };
  const resolveRoleLabel = (roleKey: string) => `role:${roleKey}`;

  it('maps participant suggestion with company-user metadata', () => {
    const suggestion = {
      id: 'member-1',
      name: 'Alex',
      email: 'alex@example.com',
      avatar: 'https://example.com/avatar.png',
    };
    const sourceMap = new Map([
      [
        'member-1',
        {
          id: 'member-1',
          spec: 'Engineer',
          role: 'admin',
        },
      ],
    ]);

    expect(mapSuggestionToParticipant(suggestion, sourceMap, normalizeRoleKey, resolveRoleLabel)).toEqual({
      id: 'member-1',
      name: 'Alex',
      email: 'alex@example.com',
      avatar: 'https://example.com/avatar.png',
      position: 'Engineer',
      role: 'role:admin',
      roleKey: 'admin',
    });
  });

  it('appends participant only when id is missing in current list', () => {
    const existing: Participant[] = [
      {
        id: 'member-1',
        name: 'Alex',
      },
    ];
    const next: Participant = {
      id: 'member-2',
      name: 'Sam',
    };

    expect(appendParticipantIfMissing(existing, next)).toEqual([
      {
        id: 'member-1',
        name: 'Alex',
      },
      {
        id: 'member-2',
        name: 'Sam',
      },
    ]);
    expect(appendParticipantIfMissing(existing, { id: 'member-1', name: 'Duplicate' })).toEqual(existing);
  });
});
