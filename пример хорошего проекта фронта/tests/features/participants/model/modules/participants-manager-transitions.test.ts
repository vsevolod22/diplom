jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  },
}));

import {
  addParticipantToList,
  buildParticipantIdSet,
  removeParticipantFromList,
  resolveParticipantsProjectSync,
} from '@/features/participants/model/modules/participants-manager-transitions';
import type {
  Participant,
  ParticipantMember,
  ParticipantSuggestion,
} from '@/features/participants/model/types';
import { getUserRoleLabel } from '@/shared/utils/roles';

const createSuggestion = (
  overrides: Partial<ParticipantSuggestion> & Pick<ParticipantSuggestion, 'id'>,
): ParticipantSuggestion => ({
  id: overrides.id,
  name: overrides.name ?? null,
  email: overrides.email ?? null,
  avatar: overrides.avatar ?? null,
});

const createParticipant = (
  overrides: Partial<Participant> & Pick<Participant, 'id'>,
): Participant => ({
  id: overrides.id,
  name: overrides.name ?? null,
  email: overrides.email ?? null,
  avatar: overrides.avatar ?? null,
  position: overrides.position ?? null,
  role: overrides.role ?? null,
  roleKey: overrides.roleKey ?? null,
  access: overrides.access ?? null,
});

describe('participants-manager-transitions helpers', () => {
  it('builds selected participants id set for search exclusions', () => {
    const ids = buildParticipantIdSet([
      createParticipant({ id: 'member-1' }),
      createParticipant({ id: 'member-2' }),
    ]);

    expect(ids).toEqual(new Set(['member-1', 'member-2']));
  });

  it('resolves project sync participants only when project is selected and untouched manually', () => {
    const members: ParticipantMember[] = [
      {
        user_id: 'member-1',
        full_name: 'Alice',
        role: 'admin',
      },
    ];

    expect(
      resolveParticipantsProjectSync({
        selectedProjectId: null,
        projectMembers: members,
        hasManualChanges: false,
        participants: [],
      }),
    ).toBeNull();

    expect(
      resolveParticipantsProjectSync({
        selectedProjectId: 'project-1',
        projectMembers: members,
        hasManualChanges: true,
        participants: [],
      }),
    ).toBeNull();

    expect(
      resolveParticipantsProjectSync({
        selectedProjectId: 'project-1',
        projectMembers: [],
        hasManualChanges: false,
        participants: [],
      }),
    ).toBeNull();

    const synced = resolveParticipantsProjectSync({
      selectedProjectId: 'project-1',
      projectMembers: members,
      hasManualChanges: false,
      participants: [],
    });

    expect(synced).toHaveLength(1);
    expect(synced?.[0]).toMatchObject({
      id: 'member-1',
      name: 'Alice',
      role: getUserRoleLabel('admin'),
      roleKey: 'admin',
    });
  });

  it('returns null when project sync output equals current participants', () => {
    const members: ParticipantMember[] = [
      {
        user_id: 'member-1',
        full_name: 'Alice',
      },
    ];

    const synced = resolveParticipantsProjectSync({
      selectedProjectId: 'project-1',
      projectMembers: members,
      hasManualChanges: false,
      participants: [],
    });
    expect(synced).toHaveLength(1);

    const result = resolveParticipantsProjectSync({
      selectedProjectId: 'project-1',
      projectMembers: members,
      hasManualChanges: false,
      participants: synced ?? [],
    });

    expect(result).toBeNull();
  });

  it('adds participant once and keeps existing entries untouched on duplicate', () => {
    const existing = [createParticipant({ id: 'member-1', name: 'Alice' })];

    const duplicate = addParticipantToList({
      participants: existing,
      candidate: createSuggestion({ id: 'member-1', name: 'Alice duplicate' }),
      projectMemberById: new Map(),
    });

    expect(duplicate.changed).toBe(false);
    expect(duplicate.nextParticipants).toEqual(existing);

    const added = addParticipantToList({
      participants: existing,
      candidate: createSuggestion({ id: 'member-2', name: 'Bob suggestion' }),
      projectMemberById: new Map([
        [
          'member-2',
          {
            user_id: 'member-2',
            full_name: 'Bob',
            post: 'QA',
            role: 'user',
          },
        ],
      ]),
    });

    expect(added.changed).toBe(true);
    expect(added.nextParticipants).toHaveLength(2);
    expect(added.nextParticipants[1]).toMatchObject({
      id: 'member-2',
      name: 'Bob',
      position: 'QA',
      role: getUserRoleLabel('user'),
      roleKey: 'user',
      access: 'can-view',
    });
  });

  it('removes participant by id and reports whether transition changed state', () => {
    const participants = [
      createParticipant({ id: 'member-1' }),
      createParticipant({ id: 'member-2' }),
    ];

    const removed = removeParticipantFromList({
      participants,
      participantId: 'member-2',
    });
    expect(removed.changed).toBe(true);
    expect(removed.nextParticipants.map((item) => item.id)).toEqual(['member-1']);

    const untouched = removeParticipantFromList({
      participants,
      participantId: 'missing',
    });
    expect(untouched.changed).toBe(false);
    expect(untouched.nextParticipants).toEqual(participants);
  });
});
