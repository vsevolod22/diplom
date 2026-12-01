import type { Participant } from '@/features/participants';
import {
  buildMeetingParticipantSearchSuggestions,
  createMeetingParticipantsPredicate,
  createMeetingQueriesPredicate,
  hasMeetingParticipantWithId,
  isMeetingParticipantRemovalDisabled,
  normalizeMeetingParticipantSearchQuery,
  resolveCanManageMeetingParticipants,
  resolveMeetingGlobalElevatedAccess,
  tagMeetingParticipantsWithSource,
} from '@/features/meetings/members/meeting-participants-state';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

describe('meeting-participants-state', () => {
  it('normalizes search query and resolves participants query predicate by meeting id', () => {
    const predicate = createMeetingParticipantsPredicate('meeting-1');

    expect(normalizeMeetingParticipantSearchQuery('  Alice  ')).toBe('alice');
    expect(normalizeMeetingParticipantSearchQuery(undefined)).toBe('');

    expect(
      predicate({
        queryKey: createGetQueryKey('/api/v1/meeting-user/{meeting_id}/', {
          path: { meeting_id: 'meeting-1' },
        }),
      }),
    ).toBe(true);

    expect(
      predicate({
        queryKey: createGetQueryKey('/api/v1/meeting-user/{meeting_id}/', {
          path: { meeting_id: 'meeting-1' },
        }),
      }),
    ).toBe(true);

    expect(
      predicate({
        queryKey: createGetQueryKey('/api/v1/meeting-user/{meeting_id}/', {
          path: { meeting_id: 'meeting-2' },
        }),
      }),
    ).toBe(false);
  });

  it('matches meeting list/detail queries through shared predicate', () => {
    const predicate = createMeetingQueriesPredicate('meeting-7');

    expect(predicate({ queryKey: createGetQueryKey('/api/v1/meeting/') })).toBe(true);
    expect(
      predicate({
        queryKey: createGetQueryKey('/api/v1/meeting/{meeting_id}/', {
          path: { meeting_id: 'meeting-7' },
        }),
      }),
    ).toBe(true);
    expect(
      predicate({
        queryKey: createGetQueryKey('/api/v1/meeting/{meeting_id}/', {
          path: { meeting_id: 'meeting-8' },
        }),
      }),
    ).toBe(false);
    expect(predicate({ queryKey: ['post', '/api/v1/meeting/'] })).toBe(false);
  });

  it('resolves elevated access and participant-management access', () => {
    expect(
      resolveMeetingGlobalElevatedAccess({
        meetingScopedHasElevatedAccess: false,
        meetingScopedIsCreator: false,
        meetingScopedRole: null,
        userRole: 'admin',
      }),
    ).toBe(true);

    expect(
      resolveCanManageMeetingParticipants({
        currentMeetingParticipantRole: 'user',
        currentMeetingParticipantRoleKey: null,
        currentMeetingParticipantIsCreator: false,
        hasGlobalElevatedAccess: false,
      }),
    ).toBe(false);

    expect(
      resolveCanManageMeetingParticipants({
        currentMeetingParticipantRole: null,
        currentMeetingParticipantRoleKey: 'super_admin',
        currentMeetingParticipantIsCreator: false,
        hasGlobalElevatedAccess: false,
      }),
    ).toBe(true);
  });

  it('builds searchable suggestions and removes project/current participants', () => {
    const participants: Participant[] = [
      {
        id: 'member-2',
        name: 'Existing Member',
        email: 'member-2@example.com',
        avatar: null,
        position: null,
        role: 'user',
        roleKey: 'user',
        access: null,
      },
    ];

    const suggestions = buildMeetingParticipantSearchSuggestions({
      query: 'ali',
      companyUsers: [
        { id: 'member-1', full_name: 'Alice Cooper', email: 'alice@example.com' },
        { id: 'member-2', full_name: 'Existing Member', email: 'member-2@example.com' },
        { id: 'member-3', full_name: 'Project Member', email: 'project@example.com' },
      ],
      projectUserIds: new Set(['member-3']),
      participants,
      mapCompanyUserToSuggestion: (candidate) => {
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
          return null;
        }

        const source = candidate as { id?: unknown; full_name?: unknown; email?: unknown };
        if (typeof source.id !== 'string') {
          return null;
        }

        return {
          id: source.id,
          name: typeof source.full_name === 'string' ? source.full_name : null,
          email: typeof source.email === 'string' ? source.email : null,
          avatar: null,
        };
      },
    });

    expect(suggestions).toEqual([
      {
        id: 'member-1',
        name: 'Alice Cooper',
        email: 'alice@example.com',
        avatar: null,
      },
    ]);

    expect(hasMeetingParticipantWithId(participants, 'member-2')).toBe(true);
    expect(hasMeetingParticipantWithId(participants, 'missing')).toBe(false);
  });

  it('shares remove-disabled rule between actions and decorators', () => {
    const participants: Participant[] = [
      {
        id: 'project-member',
        name: 'Project Member',
        email: 'project@example.com',
        avatar: null,
        position: null,
        role: 'user',
        roleKey: 'user',
        access: null,
      },
      {
        id: 'invited-member',
        name: 'Invited Member',
        email: 'invited@example.com',
        avatar: null,
        position: null,
        role: 'user',
        roleKey: 'user',
        access: null,
      },
    ];

    expect(
      isMeetingParticipantRemovalDisabled('project-member', new Set(['project-member']), true, true),
    ).toBe(true);
    expect(isMeetingParticipantRemovalDisabled('invited-member', new Set(), true, true)).toBe(false);

    expect(tagMeetingParticipantsWithSource(participants, new Set(['project-member']))).toEqual([
      {
        ...participants[0],
        source: 'project',
      },
      {
        ...participants[1],
        source: 'invited',
      },
    ]);
  });
});
