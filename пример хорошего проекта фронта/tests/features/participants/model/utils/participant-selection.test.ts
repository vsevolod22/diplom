import { buildExcludedParticipantIds } from '@/features/participants/model/utils/participant-selection';

describe('TASK-090 participants selection adapter', () => {
  it('builds excluded ids from selected list and current user id', () => {
    const excludedIds = buildExcludedParticipantIds(['member-1', 'member-2'], 'current-user');

    expect(Array.from(excludedIds).sort()).toEqual(['current-user', 'member-1', 'member-2']);
  });

  it('ignores empty current user id value', () => {
    const excludedIds = buildExcludedParticipantIds(['member-1'], '');

    expect(Array.from(excludedIds)).toEqual(['member-1']);
  });
});
