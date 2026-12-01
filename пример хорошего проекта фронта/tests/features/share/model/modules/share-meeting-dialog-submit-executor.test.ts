import { createShareMeetingDialogSubmitExecution } from '@/features/share/model/modules/share-meeting-dialog-submit-executor';
import { createShareMeetingDialogSubmitPlan } from '@/features/share/model/modules/share-meeting-dialog-submit';

describe('share-meeting-dialog-submit-executor', () => {
  it('routes email submit plan to email request and callback', async () => {
    const submitPlan = createShareMeetingDialogSubmitPlan({
      meetingId: 'meeting-1',
      meetingTitle: 'Weekly sync',
      action: 'email',
      fileType: 'summary',
      format: 'pdf',
      email: 'user@example.com',
    });
    const sendMeetingShareEmail = jest.fn().mockResolvedValue({ ok: true });
    const downloadMeetingShare = jest.fn().mockResolvedValue({ ok: true });
    const onSendEmail = jest.fn();
    const onDownload = jest.fn();

    const submitExecution = createShareMeetingDialogSubmitExecution(submitPlan, {
      sendMeetingShareEmail,
      downloadMeetingShare,
      onSendEmail,
      onDownload,
    });

    await expect(submitExecution.requestPromise).resolves.toEqual({ ok: true });
    expect(submitExecution.onSuccess).toBe(onSendEmail);
    expect(sendMeetingShareEmail).toHaveBeenCalledWith(submitPlan.request);
    expect(downloadMeetingShare).not.toHaveBeenCalled();
  });

  it('routes download submit plan to download request and callback', async () => {
    const submitPlan = createShareMeetingDialogSubmitPlan({
      meetingId: 'meeting-2',
      meetingTitle: 'Sprint review',
      action: 'download',
      fileType: 'todo',
      format: 'txt',
      email: 'ignored@example.com',
    });
    const sendMeetingShareEmail = jest.fn().mockResolvedValue({ ok: true });
    const downloadMeetingShare = jest.fn().mockResolvedValue({ ok: true });
    const onSendEmail = jest.fn();
    const onDownload = jest.fn();

    const submitExecution = createShareMeetingDialogSubmitExecution(submitPlan, {
      sendMeetingShareEmail,
      downloadMeetingShare,
      onSendEmail,
      onDownload,
    });

    await expect(submitExecution.requestPromise).resolves.toEqual({ ok: true });
    expect(submitExecution.onSuccess).toBe(onDownload);
    expect(downloadMeetingShare).toHaveBeenCalledWith(submitPlan.request);
    expect(sendMeetingShareEmail).not.toHaveBeenCalled();
  });
});
