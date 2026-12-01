import {
  createShareMeetingDialogResetAction,
  shareMeetingDialogFormReducer,
} from '@/features/share/model/modules/share-meeting-dialog-form-reducer';
import { createShareMeetingDialogFormState } from '@/features/share/model/modules/share-meeting-dialog-state';

describe('share-meeting-dialog-form-reducer', () => {
  it('updates each form field through reducer actions', () => {
    let state = createShareMeetingDialogFormState(undefined);

    state = shareMeetingDialogFormReducer(state, {
      type: 'setAction',
      value: 'download',
    });
    state = shareMeetingDialogFormReducer(state, {
      type: 'setFileType',
      value: 'summary',
    });
    state = shareMeetingDialogFormReducer(state, {
      type: 'setFormat',
      value: 'pdf',
    });
    state = shareMeetingDialogFormReducer(state, {
      type: 'setEmail',
      value: 'user@example.com',
    });

    expect(state).toEqual({
      action: 'download',
      fileType: 'summary',
      format: 'pdf',
      email: 'user@example.com',
    });
  });

  it('resets state from current default values snapshot', () => {
    const initialState = createShareMeetingDialogFormState({
      action: 'download',
      fileType: 'todo',
      format: 'markdown',
      email: 'old@example.com',
    });

    const changedState = shareMeetingDialogFormReducer(initialState, {
      type: 'setEmail',
      value: 'new@example.com',
    });

    const resetState = shareMeetingDialogFormReducer(
      changedState,
      createShareMeetingDialogResetAction({
        action: 'email',
        format: 'docx',
      }),
    );

    expect(resetState).toEqual({
      action: 'email',
      fileType: 'transcript',
      format: 'docx',
      email: '',
    });
  });
});
