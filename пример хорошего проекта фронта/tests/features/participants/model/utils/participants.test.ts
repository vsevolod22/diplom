jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  },
}));

import {
  buildSuggestionsFromMembers,
  mapProjectMemberToParticipant,
  resolveMemberId,
} from '@/features/participants/model/utils/participants';
import { getUserRoleLabel } from '@/shared/utils/roles';

describe('TASK-090 participants utils contracts', () => {
  it('resolves member id from supported input fields', () => {
    expect(resolveMemberId({ user_id: 'user-1' })).toBe('user-1');
    expect(resolveMemberId({ userId: 42 })).toBe('42');
    expect(resolveMemberId({ uuid: 'uuid-1' })).toBe('uuid-1');
  });

  it('maps external participant source to participant entity via local contract', () => {
    const participant = mapProjectMemberToParticipant(
      {
        user_id: 'member-7',
        full_name: 'Alice Doe',
        email: 'alice@example.com',
        image_url: 'https://cdn.test/avatar.png',
        spec: 'Designer',
        role: 'admin',
        access: 'can-edit',
      },
      { position: null, role: null, access: null },
    );

    expect(participant).toMatchObject({
      id: 'member-7',
      name: 'Alice Doe',
      email: 'alice@example.com',
      avatar: 'https://cdn.test/avatar.png',
      position: 'Designer',
      role: getUserRoleLabel('admin'),
      roleKey: 'admin',
      access: 'can-edit',
    });
  });

  it('builds unique participant suggestions by resolved id', () => {
    const suggestions = buildSuggestionsFromMembers([
      { user_id: 'member-1', full_name: 'Alice' },
      { user_id: 'member-1', full_name: 'Alice duplicate' },
      { user_id: 'member-2', email: 'bob@example.com' },
    ]);

    expect(suggestions).toHaveLength(2);
    expect(suggestions.map((suggestion) => suggestion.id)).toEqual(['member-1', 'member-2']);
  });
});
