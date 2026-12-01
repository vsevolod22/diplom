import { describe, expect, test } from '@jest/globals';
import { parseCurrentUserResponse } from '../../../../../../src/features/auth/model/api/users/current-user-response';

describe('parseCurrentUserResponse (TASK-019)', () => {
  test('returns undefined for non-object payloads', () => {
    expect(parseCurrentUserResponse(undefined)).toBeUndefined();
    expect(parseCurrentUserResponse(null)).toBeUndefined();
    expect(parseCurrentUserResponse('user')).toBeUndefined();
    expect(parseCurrentUserResponse(42)).toBeUndefined();
    expect(parseCurrentUserResponse([])).toBeUndefined();
  });

  test('maps known /users/me fields to typed user contract', () => {
    const parsed = parseCurrentUserResponse({
      id: 'user-1',
      user_id: 'legacy-1',
      userId: 'camel-1',
      uuid: 'uuid-1',
      email: 'user@example.com',
      full_name: 'Test User',
      name: 'User',
      spec: 'Engineer',
      post: 'Lead',
      company_id: null,
      role: 'admin',
      access: 'full',
      is_superuser: true,
      is_creator: false,
      avatar: null,
      image_url: 'https://cdn.example.com/avatar.png',
      permissions: ['project:read', 'project:write'],
      is_delete: false,
      lang: 'ru',
      is_meeting_notif: true,
      is_summary_notif: false,
      ignored: 'value',
    });

    expect(parsed).toEqual({
      id: 'user-1',
      user_id: 'legacy-1',
      userId: 'camel-1',
      uuid: 'uuid-1',
      email: 'user@example.com',
      full_name: 'Test User',
      name: 'User',
      spec: 'Engineer',
      post: 'Lead',
      company_id: null,
      role: 'admin',
      access: 'full',
      is_superuser: true,
      is_creator: false,
      avatar: null,
      image_url: 'https://cdn.example.com/avatar.png',
      permissions: ['project:read', 'project:write'],
      is_delete: false,
      lang: 'ru',
      is_meeting_notif: true,
      is_summary_notif: false,
    });
  });

  test('drops fields with invalid runtime types', () => {
    const parsed = parseCurrentUserResponse({
      id: 123,
      email: ['user@example.com'],
      company_id: 999,
      is_superuser: 'true',
      permissions: ['project:read', 404],
      image_url: { url: 'x' },
    });

    expect(parsed).toEqual({});
  });
});
