import { toProjectMembers } from '@/features/projects/modules/settings/project-members';

describe('TASK-027 project settings members typing', () => {
  it('returns typed project members from mixed members payload', () => {
    const normalized = toProjectMembers([
      undefined,
      'unexpected',
      { user_id: 'u-1', role: 'admin', is_creator: true },
      { id: 'u-2', role: 'member' },
      100,
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized[0]?.user_id).toBe('u-1');
    expect(normalized[1]?.id).toBe('u-2');
  });

  it('returns empty list when payload is not an array', () => {
    expect(toProjectMembers(null)).toEqual([]);
    expect(toProjectMembers({ members: [] })).toEqual([]);
  });
});
