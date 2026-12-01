import type { ShareMeetingDialogSubmitValues } from '../form/share-meeting-dialog-form';
import { DOWNLOAD_TOAST_KEYS, EMAIL_TOAST_KEYS } from '../constants/constants';
import type { ShareMeetingDialogPayload, ShareMeetingDialogSubmitPlan } from '../types/types';

// Входные параметры построения submit-плана.
interface CreateShareMeetingDialogSubmitPlanParams {
  meetingId?: string;
  meetingTitle?: string;
  values: ShareMeetingDialogSubmitValues;
}

/**
 * Преобразует значения формы в план выполнения действия шеринга.
 * @param meetingId Идентификатор встречи.
 * @param meetingTitle Название встречи.
 * @param values Парсенные значения формы.
 */
export const createShareMeetingDialogSubmitPlan = ({
  meetingId,
  meetingTitle,
  values,
}: CreateShareMeetingDialogSubmitPlanParams): ShareMeetingDialogSubmitPlan => {
  const payload: ShareMeetingDialogPayload = {
    meetingId,
    meetingTitle,
    action: values.action,
    fileType: values.fileType,
    format: values.format,
    email: values.action === 'email' ? values.email : undefined,
  };

  if (values.action === 'email') {
    return {
      action: values.action,
      payload,
      toastKeys: EMAIL_TOAST_KEYS,
      request: {
        meetingId,
        fileType: values.fileType,
        format: values.format,
        email: values.email,
      },
    };
  }

  return {
    action: values.action,
    payload,
    toastKeys: DOWNLOAD_TOAST_KEYS,
    request: {
      meetingId,
      meetingTitle,
      fileType: values.fileType,
      format: values.format,
    },
  };
};
