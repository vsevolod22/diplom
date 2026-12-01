import {
  filterParticipantSuggestions,
  mergeParticipantSuggestions,
} from '@/features/participants/model/modules/participant-suggestions';
import type { ParticipantSuggestion } from '@/features/participants/model/types';

const createSuggestion = (
  overrides: Partial<ParticipantSuggestion> & Pick<ParticipantSuggestion, 'id'>,
): ParticipantSuggestion => ({
  id: overrides.id,
  name: overrides.name ?? null,
  email: overrides.email ?? null,
  avatar: overrides.avatar ?? null,
});

describe('participants suggestion modules', () => {
  it('merges project and external suggestions without duplicates by id', () => {
    const primary = [
      createSuggestion({ id: 'member-1', name: 'Alice' }),
      createSuggestion({ id: 'member-2', name: 'Bob' }),
    ];
    const secondary = [
      createSuggestion({ id: 'member-2', name: 'Bob external duplicate' }),
      createSuggestion({ id: 'member-3', email: 'carol@example.com' }),
    ];

    const result = mergeParticipantSuggestions({ primary, secondary });

    expect(result).toEqual([
      createSuggestion({ id: 'member-1', name: 'Alice' }),
      createSuggestion({ id: 'member-2', name: 'Bob' }),
      createSuggestion({ id: 'member-3', email: 'carol@example.com' }),
    ]);
  });

  it('filters suggestions by query and excluded ids', () => {
    const suggestions = [
      createSuggestion({ id: 'member-1', name: 'Alice Doe', email: 'alice@example.com' }),
      createSuggestion({ id: 'member-2', name: 'Bob', email: 'bob@example.com' }),
      createSuggestion({ id: 'member-3', name: null, email: 'carol@example.com' }),
    ];

    const result = filterParticipantSuggestions({
      suggestions,
      query: ' EXAMPLE ',
      excludedIds: new Set(['member-2']),
    });

    expect(result.map((item) => item.id)).toEqual(['member-1', 'member-3']);
  });

  it('returns non-excluded suggestions when query is empty', () => {
    const suggestions = [
      createSuggestion({ id: 'member-1', name: 'Alice' }),
      createSuggestion({ id: 'member-2', name: 'Bob' }),
    ];

    const result = filterParticipantSuggestions({
      suggestions,
      query: '   ',
      excludedIds: new Set(['member-1']),
    });

    expect(result).toEqual([createSuggestion({ id: 'member-2', name: 'Bob' })]);
  });
});
