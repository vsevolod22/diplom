import {
  createShareMeetingDialogFormState,
  isShareMeetingDialogEmailAction,
  isShareMeetingDialogSubmitDisabled,
  resolveShareMeetingDialogSubmitLabelKey,
} from '@/features/share/model/modules/share-meeting-dialog-state';

describe('share-meeting-dialog-state', () => {
  it('builds default form state when dialog defaults are not provided', () => {
    expect(createShareMeetingDialogFormState(undefined)).toEqual({
      action: 'email',
      fileType: 'transcript',
      format: 'txt',
      email: '',
    });
  });

  it('applies provided default values and keeps unspecified fields from defaults', () => {
    expect(
      createShareMeetingDialogFormState({
        action: 'download',
        format: 'pdf',
      }),
    ).toEqual({
      action: 'download',
      fileType: 'transcript',
      format: 'pdf',
      email: '',
    });
  });

  it('identifies email action and resolves submit label key', () => {
    expect(isShareMeetingDialogEmailAction('email')).toBe(true);
    expect(isShareMeetingDialogEmailAction('download')).toBe(false);
    expect(resolveShareMeetingDialogSubmitLabelKey('email')).toBe('submit');
    expect(resolveShareMeetingDialogSubmitLabelKey('download')).toBe('action.download');
  });

  it('disables submit only for busy state or empty email in email mode', () => {
    expect(
      isShareMeetingDialogSubmitDisabled({
        action: 'email',
        email: '   ',
        isBusy: false,
      }),
    ).toBe(true);
    expect(
      isShareMeetingDialogSubmitDisabled({
        action: 'download',
        email: '   ',
        isBusy: false,
      }),
    ).toBe(false);
    expect(
      isShareMeetingDialogSubmitDisabled({
        action: 'download',
        email: 'user@example.com',
        isBusy: true,
      }),
    ).toBe(true);
  });
});
