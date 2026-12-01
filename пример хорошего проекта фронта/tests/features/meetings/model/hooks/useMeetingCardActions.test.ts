import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const useStateMock = jest.fn();
const useRefMock = jest.fn();
const deleteMeetingAsyncMock = jest.fn();

jest.mock('react', () => ({
  useState: <T>(initialValue: T) => useStateMock(initialValue),
  useRef: <T>(initialValue: T) => useRefMock(initialValue),
}));

jest.mock('@/features/meetings/core', () => ({
  useDeleteMeeting: () => ({
    deleteMeetingAsync: deleteMeetingAsyncMock,
    isPending: false,
  }),
}));

import {
  canDeleteMeetingByRole,
  useMeetingCardActions,
} from '@/features/meetings/list/use-meeting-card-actions';

describe('useMeetingCardActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useStateMock.mockReset();
    useRefMock.mockReset();
    deleteMeetingAsyncMock.mockReset();
  });

  it('allows delete only for admin and super_admin roles', () => {
    expect(canDeleteMeetingByRole('admin')).toBe(true);
    expect(canDeleteMeetingByRole('super_admin')).toBe(true);
    expect(canDeleteMeetingByRole('member')).toBe(false);
    expect(canDeleteMeetingByRole(null)).toBe(false);
    expect(canDeleteMeetingByRole(undefined)).toBe(false);
  });

  it('opens share and participants dialogs through hidden trigger refs', () => {
    const setDeleteDialogOpen = jest.fn();
    const shareClick = jest.fn();
    const participantsClick = jest.fn();

    useRefMock.mockReturnValueOnce({ current: { click: shareClick } });
    useRefMock.mockReturnValueOnce({ current: { click: participantsClick } });
    useStateMock.mockReturnValue([false, setDeleteDialogOpen]);

    const actions = useMeetingCardActions({
      meetingId: 'meeting-42',
      role: 'admin',
    });

    actions.openShareDialog();
    actions.openParticipantsDialog();

    expect(shareClick).toHaveBeenCalledTimes(1);
    expect(participantsClick).toHaveBeenCalledTimes(1);
  });

  it('does not open delete dialog for non-admin roles', () => {
    const setDeleteDialogOpen = jest.fn();

    useRefMock.mockReturnValueOnce({ current: null });
    useRefMock.mockReturnValueOnce({ current: null });
    useStateMock.mockReturnValue([false, setDeleteDialogOpen]);

    const actions = useMeetingCardActions({
      meetingId: 'meeting-43',
      role: 'member',
    });

    expect(actions.requestDelete()).toBe(false);
    expect(setDeleteDialogOpen).not.toHaveBeenCalled();
  });

  it('opens delete dialog for admin and confirms deletion with close in finally', async () => {
    const setDeleteDialogOpen = jest.fn();

    useRefMock.mockReturnValueOnce({ current: null });
    useRefMock.mockReturnValueOnce({ current: null });
    useStateMock.mockReturnValue([false, setDeleteDialogOpen]);
    deleteMeetingAsyncMock.mockResolvedValue(undefined);

    const actions = useMeetingCardActions({
      meetingId: 'meeting-44',
      role: 'admin',
    });

    expect(actions.requestDelete()).toBe(true);
    expect(setDeleteDialogOpen).toHaveBeenCalledWith(true);

    actions.confirmDelete();
    await Promise.resolve();
    await Promise.resolve();

    expect(deleteMeetingAsyncMock).toHaveBeenCalledWith('meeting-44');
    expect(setDeleteDialogOpen).toHaveBeenCalledWith(false);
  });
});
