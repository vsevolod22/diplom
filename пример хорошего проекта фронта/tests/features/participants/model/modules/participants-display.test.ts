import {
  buildParticipantDisplayMeta,
  resolveParticipantDisplayName,
  resolveParticipantInitials,
} from '@/features/participants/model/modules/participants-display';

describe('participants-display helpers', () => {
  it('resolves display name from name/email/fallback priority', () => {
    expect(
      resolveParticipantDisplayName({
        source: { name: 'Alice Doe', email: 'alice@example.com' },
        fallbackName: 'Unknown',
      }),
    ).toBe('Alice Doe');

    expect(
      resolveParticipantDisplayName({
        source: { name: null, email: 'alice@example.com' },
        fallbackName: 'Unknown',
      }),
    ).toBe('alice@example.com');

    expect(
      resolveParticipantDisplayName({
        source: { name: null, email: null },
        fallbackName: 'Unknown',
      }),
    ).toBe('Unknown');
  });

  it('builds initials from the same source chain with fallback marker', () => {
    expect(
      resolveParticipantInitials({
        source: { name: 'Alice Doe', email: 'alice@example.com' },
        fallbackName: 'Unknown',
      }),
    ).toBe('AD');

    expect(
      resolveParticipantInitials({
        source: { name: null, email: 'qa@example.com' },
        fallbackName: 'Unknown',
      }),
    ).toBe('Q?');

    expect(
      resolveParticipantInitials({
        source: { name: '', email: '' },
        fallbackName: '',
      }),
    ).toBe('??');
  });

  it('returns display metadata tuple for UI rendering', () => {
    expect(
      buildParticipantDisplayMeta({
        source: { name: null, email: 'john@example.com' },
        fallbackName: 'Unknown',
      }),
    ).toEqual({
      displayName: 'john@example.com',
      initials: 'J?',
    });
  });
});
