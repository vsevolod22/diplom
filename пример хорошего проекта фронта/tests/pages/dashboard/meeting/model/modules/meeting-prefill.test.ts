import type { ApiSchemas } from '@/shared/api/schema-compat';
import {
  applyMeetingEntityPrefill,
  applyMeetingLocationPrefill,
  syncDraftMeetingIdRef,
  toClockTime,
  toRoundedHalfHourTime,
} from '@/pages/dashboard/meeting/model/modules/meeting-prefill';

describe('meeting-prefill helpers', () => {
  it('formats time strings for rounded and exact time variants', () => {
    const date = new Date(2026, 2, 2, 11, 44);
    expect(toRoundedHalfHourTime(date)).toBe('11:30');
    expect(toClockTime(date)).toBe('11:44');
  });

  it('applies location prefill when page is in create mode', () => {
    const setValue = jest.fn();
    const startDate = new Date(2026, 2, 2, 9, 18);

    applyMeetingLocationPrefill({
      editingMeetingId: null,
      locationState: {
        startDate,
        projectId: null,
        projectTitle: 'Alpha',
      },
      setValue,
    });

    const startDateCall = setValue.mock.calls.find(([field]) => field === 'startDate');
    expect(startDateCall).toBeDefined();
    expect(startDateCall?.[1]).toBeInstanceOf(Date);
    expect(setValue).toHaveBeenCalledWith('startTime', toRoundedHalfHourTime(startDate));
    expect(setValue).toHaveBeenCalledWith('projectId', '');
    expect(setValue).toHaveBeenCalledWith('projectTitle', 'Alpha');
  });

  it('skips location prefill when page is in edit mode', () => {
    const setValue = jest.fn();

    applyMeetingLocationPrefill({
      editingMeetingId: 'meeting-1',
      locationState: {
        startDate: new Date(2026, 2, 2, 9, 18),
      },
      setValue,
    });

    expect(setValue).not.toHaveBeenCalled();
  });

  it('applies meeting entity prefill and resets participants', () => {
    const setValue = jest.fn();
    const onResetParticipants = jest.fn();
    const startDate = new Date(2026, 2, 2, 8, 17);
    const meeting = {
      id: 'meeting-1',
      title: 'Weekly sync',
      project_id: 'project-42',
      project_title: 'Platform',
      start_datetime: startDate.toISOString(),
      status: 'new',
      tags: ['draft', 'retro'],
    } as ApiSchemas['MeetingDTO'];

    applyMeetingEntityPrefill({
      editingMeetingId: 'meeting-1',
      meeting,
      setValue,
      onResetParticipants,
    });

    expect(setValue).toHaveBeenCalledWith('title', 'Weekly sync');
    expect(setValue).toHaveBeenCalledWith('projectId', 'project-42');
    expect(setValue).toHaveBeenCalledWith('projectTitle', 'Platform');
    expect(setValue).toHaveBeenCalledWith('startTime', toClockTime(startDate));
    expect(setValue).toHaveBeenCalledWith('status', 'new');
    expect(setValue).toHaveBeenCalledWith('tags', ['draft', 'retro']);
    expect(onResetParticipants).toHaveBeenCalledTimes(1);
  });

  it('normalizes invalid tags to an empty list', () => {
    const setValue = jest.fn();

    applyMeetingEntityPrefill({
      editingMeetingId: 'meeting-1',
      meeting: {
        id: 'meeting-1',
        tags: null,
      } as ApiSchemas['MeetingDTO'],
      setValue,
      onResetParticipants: jest.fn(),
    });

    expect(setValue).toHaveBeenCalledWith('tags', []);
  });

  it('syncs draft meeting id ref by meeting tags and location id', () => {
    const draftMeetingIdRef = { current: null as string | null };

    syncDraftMeetingIdRef({
      editingMeetingId: 'meeting-1',
      meeting: {
        id: 'meeting-1',
        tags: ['draft'],
      } as ApiSchemas['MeetingDTO'],
      draftMeetingIdRef,
      locationMeetingId: 'meeting-1',
    });
    expect(draftMeetingIdRef.current).toBe('meeting-1');

    syncDraftMeetingIdRef({
      editingMeetingId: 'meeting-1',
      meeting: {
        id: 'meeting-1',
        tags: ['published'],
      } as ApiSchemas['MeetingDTO'],
      draftMeetingIdRef,
      locationMeetingId: 'meeting-1',
    });
    expect(draftMeetingIdRef.current).toBeNull();
  });
});
