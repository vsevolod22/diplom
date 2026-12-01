import { isMeetingDetailQueryKey, isMeetingListQueryKey, meetingQueryKeys } from '@/features/meetings/core/meeting-query-keys';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

describe('meetingQueryKeys', () => {
  it('builds list and summary keys in unified kubb-style format', () => {
    expect(
      meetingQueryKeys.list({
        title: 'demo',
        sort_by: 'created_at',
      }),
    ).toEqual(
      createGetQueryKey('/api/v1/meeting/', {
        query: {
          title: 'demo',
          sort_by: 'created_at',
        },
      }),
    );

    expect(meetingQueryKeys.summary('meeting-1')).toEqual(
      createGetQueryKey('/api/v1/meeting/{meeting_id}/summary/', {
        path: {
          meeting_id: 'meeting-1',
        },
      }),
    );
  });

  it('recognizes list keys for both path and legacy prefixes', () => {
    expect(isMeetingListQueryKey(createGetQueryKey('/api/v1/meeting/'))).toBe(true);
    expect(isMeetingListQueryKey(['meetings', 'search', 'created_at', 'desc'])).toBe(true);
    expect(isMeetingListQueryKey(createGetQueryKey('/api/v1/project/'))).toBe(false);
  });

  it('matches meeting detail key by meeting id', () => {
    const detailKey = createGetQueryKey('/api/v1/meeting/{meeting_id}/', {
      path: { meeting_id: 'meeting-42' },
    });
    expect(isMeetingDetailQueryKey(detailKey, 'meeting-42')).toBe(true);
    expect(isMeetingDetailQueryKey(detailKey, 'meeting-43')).toBe(false);
  });
});
