jest.mock('@/features/projects', () => ({
  useProjectUsers: jest.fn(),
}));

import {
  mapProjectUsersToAssignees,
  toProjectAssignee,
} from '@/features/meetings/todo/model';

describe('todo project users adapter', () => {
  it('maps project users to assignees using stable id and name fallbacks', () => {
    expect(
      mapProjectUsersToAssignees([
        { user_id: 42, full_name: 'Alice Smith', email: 'alice@example.com' },
        { id: 'user-2', name: 'Bob', email: 'bob@example.com' },
        { user_id: 'user-3', email: 'charlie@example.com' },
        { user_id: 'user-4' },
      ]),
    ).toEqual([
      { id: '42', name: 'Alice Smith', email: 'alice@example.com' },
      { id: 'user-2', name: 'Bob', email: 'bob@example.com' },
      { id: 'user-3', name: 'charlie@example.com', email: 'charlie@example.com' },
      { id: 'user-4', name: 'Без имени', email: null },
    ]);
  });

  it('skips users without id and returns null for invalid records', () => {
    expect(toProjectAssignee({ user_id: null, full_name: 'Missing id' })).toBeNull();
    expect(toProjectAssignee('not-an-object')).toBeNull();

    expect(
      mapProjectUsersToAssignees([
        { id: null, name: 'invalid' },
        { user_id: undefined, email: 'invalid@example.com' },
        { user_id: 'ok-1', name: 'Valid User' },
      ]),
    ).toEqual([{ id: 'ok-1', name: 'Valid User', email: null }]);
  });

  it('returns empty list for non-array input', () => {
    expect(mapProjectUsersToAssignees(null)).toEqual([]);
    expect(mapProjectUsersToAssignees({})).toEqual([]);
  });
});
