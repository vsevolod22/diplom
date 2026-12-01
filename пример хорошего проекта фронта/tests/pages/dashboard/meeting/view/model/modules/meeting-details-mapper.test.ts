import {
  buildRecording,
  formatDateTime,
  formatDurationFromSeconds,
  mapMembersToParticipants,
} from '@/pages/dashboard/meeting/view/model/modules/meeting-details-mapper';
import type { MeetingRecordingAsset } from '@/pages/dashboard/meeting/view/model/types';

describe('meeting-details-mapper', () => {
  const placeholder: MeetingRecordingAsset = {
    title: 'placeholder',
    description: 'placeholder',
    durationLabel: '00:10',
    poster: 'poster.png',
    source: {
      src: 'placeholder.mp4',
      type: 'video/mp4',
    },
  };

  it('formats duration from number/string and handles invalid values', () => {
    expect(formatDurationFromSeconds(65)).toBe('01:05');
    expect(formatDurationFromSeconds('3661')).toBe('01:01:01');
    expect(formatDurationFromSeconds(-1)).toBe('00:00');
    expect(formatDurationFromSeconds('bad')).toBe('00:00');
  });

  it('formats datetime with fallback for invalid input', () => {
    expect(formatDateTime(undefined, 'ru-RU')).toBe('—');
    expect(formatDateTime('invalid-date', 'ru-RU')).toBe('—');
    expect(formatDateTime('2026-03-14T10:00:00.000Z', 'ru-RU')).toContain('2026');
  });

  it('maps and deduplicates members into participants', () => {
    const members = [
      { user_id: 'user-1', full_name: 'Alice', image_url: 'https://cdn/avatar.png' },
      { user_id: 'user-1', full_name: 'Alice duplicate' },
      { user_id: 2, email: 'bob@example.com', avatar: 'https://cdn/bob.png' },
      { user_id: 'user-3', full_name: 'None avatar', image_url: '/None' },
      null,
      'raw-member',
    ];

    const participants = mapMembersToParticipants(members as never);

    expect(participants).toHaveLength(4);
    expect(participants[0]).toMatchObject({ id: 'user-1', name: 'Alice' });
    expect(participants[1]).toMatchObject({ id: '2', email: 'bob@example.com' });
    expect(participants[2]).toMatchObject({ id: 'user-3', avatar: null });
    expect(participants[3]).toMatchObject({ id: 'raw-member', name: 'raw-member' });
  });

  it('builds recording payload with inferred mime and strips poster', () => {
    const recording = buildRecording(
      {
        id: 'meeting-1',
        members: [],
        record_url: 'https://cdn.example.com/file.mp3',
        record_duration_sec: 91,
      } as never,
      placeholder,
    );

    expect(recording).toBeTruthy();
    expect(recording?.source.type).toBe('audio/mp3');
    expect(recording?.source.src).toBe('https://cdn.example.com/file.mp3');
    expect(recording?.durationLabel).toBe('01:31');
    expect(recording?.poster).toBeUndefined();
  });

  it('returns null recording when url is missing', () => {
    expect(
      buildRecording(
        {
          id: 'meeting-1',
          members: [],
          record_url: null,
        } as never,
        placeholder,
      ),
    ).toBeNull();
  });
});
