import {
  buildPreparedParticipantsToolbarSuggestions,
  filterParticipantsToolbarSuggestions,
  resolveParticipantsToolbarCandidate,
  shouldShowParticipantsToolbarEmptyState,
} from '@/features/participants/model/modules/participants-toolbar-state';
import type { ParticipantSuggestion } from '@/features/participants/model/types';

const createSuggestion = (
  overrides: Partial<ParticipantSuggestion> & Pick<ParticipantSuggestion, 'id'>,
): ParticipantSuggestion => ({
  id: overrides.id,
  name: overrides.name ?? null,
  email: overrides.email ?? null,
  avatar: overrides.avatar ?? null,
});

describe('participants-toolbar-state helpers', () => {
  it('filters suggestions by query and selected/current user exclusions', () => {
    const suggestions = [
      createSuggestion({ id: 'member-1', name: 'Alice Doe', email: 'alice@example.com' }),
      createSuggestion({ id: 'member-2', name: 'Bob', email: 'bob@example.com' }),
      createSuggestion({ id: 'member-3', name: null, email: 'carol@example.com' }),
    ];

    const filtered = filterParticipantsToolbarSuggestions({
      suggestions,
      query: 'example',
      selectedParticipantIds: ['member-2'],
      currentUserId: 'member-1',
    });

    expect(filtered).toEqual([createSuggestion({ id: 'member-3', name: null, email: 'carol@example.com' })]);
  });

  it('resolves selected candidate from filtered list with fallback to all suggestions', () => {
    const filtered = [createSuggestion({ id: 'member-1', name: 'Alice' })];
    const allSuggestions = [
      ...filtered,
      createSuggestion({ id: 'member-2', name: 'Bob' }),
    ];

    expect(
      resolveParticipantsToolbarCandidate({
        candidateId: 'member-1',
        filteredSuggestions: filtered,
        allSuggestions,
      }),
    ).toEqual(createSuggestion({ id: 'member-1', name: 'Alice' }));

    expect(
      resolveParticipantsToolbarCandidate({
        candidateId: 'member-2',
        filteredSuggestions: filtered,
        allSuggestions,
      }),
    ).toEqual(createSuggestion({ id: 'member-2', name: 'Bob' }));

    expect(
      resolveParticipantsToolbarCandidate({
        candidateId: 'missing',
        filteredSuggestions: filtered,
        allSuggestions,
      }),
    ).toBeUndefined();
  });

  it('builds prepared suggestion metadata for combobox rendering', () => {
    const prepared = buildPreparedParticipantsToolbarSuggestions({
      suggestions: [
        createSuggestion({ id: 'member-1', name: 'Alice Doe', email: 'alice@example.com' }),
        createSuggestion({ id: 'member-2', name: null, email: 'john@example.com' }),
      ],
      fallbackName: 'Unknown',
    });

    expect(prepared).toEqual([
      {
        raw: createSuggestion({ id: 'member-1', name: 'Alice Doe', email: 'alice@example.com' }),
        displayName: 'Alice Doe',
        initials: 'AD',
      },
      {
        raw: createSuggestion({ id: 'member-2', name: null, email: 'john@example.com' }),
        displayName: 'john@example.com',
        initials: 'J?',
      },
    ]);
  });

  it('shows empty state only for opened and loaded suggestions list', () => {
    expect(
      shouldShowParticipantsToolbarEmptyState({
        isOpen: false,
        isPrefetching: false,
        suggestionsLength: 0,
      }),
    ).toBe(false);

    expect(
      shouldShowParticipantsToolbarEmptyState({
        isOpen: true,
        isPrefetching: true,
        suggestionsLength: 0,
      }),
    ).toBe(false);

    expect(
      shouldShowParticipantsToolbarEmptyState({
        isOpen: true,
        isPrefetching: false,
        suggestionsLength: 1,
      }),
    ).toBe(false);

    expect(
      shouldShowParticipantsToolbarEmptyState({
        isOpen: true,
        isPrefetching: false,
        suggestionsLength: 0,
      }),
    ).toBe(true);
  });
});
