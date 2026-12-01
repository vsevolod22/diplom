import { createShareMeetingDialogSubmitPlan } from '@/features/share/model/modules/share-meeting-dialog-submit';

describe('share-meeting-dialog-submit', () => {
  it('builds email submit plan with trimmed email and email toast keys', () => {
    const submitPlan = createShareMeetingDialogSubmitPlan({
      meetingId: 'meeting-1',
      meetingTitle: 'Weekly sync',
      action: 'email',
      fileType: 'summary',
      format: 'pdf',
      email: '  user@example.com  ',
    });

    expect(submitPlan.action).toBe('email');
    expect(submitPlan.toastKeys).toEqual({
      loading: 'toast.sending',
      success: 'toast.email_success',
      error: 'toast.email_error',
    });
    expect(submitPlan.request).toEqual({
      meetingId: 'meeting-1',
      fileType: 'summary',
      format: 'pdf',
      email: 'user@example.com',
    });
    expect(submitPlan.payload).toEqual({
      meetingId: 'meeting-1',
      meetingTitle: 'Weekly sync',
      action: 'email',
      fileType: 'summary',
      format: 'pdf',
      email: 'user@example.com',
    });
  });

  it('builds download submit plan and keeps payload email optional', () => {
    const submitPlan = createShareMeetingDialogSubmitPlan({
      meetingId: 'meeting-2',
      meetingTitle: 'Sprint review',
      action: 'download',
      fileType: 'todo',
      format: 'txt',
      email: '   ',
    });

    expect(submitPlan.action).toBe('download');
    expect(submitPlan.toastKeys).toEqual({
      loading: 'toast.downloading',
      success: 'toast.download_success',
      error: 'toast.download_error',
    });
    expect(submitPlan.request).toEqual({
      meetingId: 'meeting-2',
      meetingTitle: 'Sprint review',
      fileType: 'todo',
      format: 'txt',
    });
    expect(submitPlan.payload).toEqual({
      meetingId: 'meeting-2',
      meetingTitle: 'Sprint review',
      action: 'download',
      fileType: 'todo',
      format: 'txt',
      email: undefined,
    });
  });
});
