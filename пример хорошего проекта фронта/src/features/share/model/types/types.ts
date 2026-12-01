import type React from 'react';

// Поддерживаемые пользовательские действия в диалоге шеринга.
export type ShareAction = 'email' | 'download';
// Наборы материалов встречи для отправки/скачивания.
export type ShareFileType = 'transcript' | 'summary' | 'todo' | 'all';
// Поддерживаемые форматы экспортируемого файла.
export type ShareFormat = 'txt' | 'pdf' | 'docx' | 'markdown';

// Ключи тостов для статусов отправки.
export interface ShareMeetingDialogToastKeys {
  loading: 'toast.sending' | 'toast.downloading';
  success: 'toast.email_success' | 'toast.download_success';
  error: 'toast.email_error' | 'toast.download_error';
}

// Каноническая полезная нагрузка действия шеринга.
export interface ShareMeetingDialogPayload {
  meetingId?: string;
  meetingTitle?: string;
  action: ShareAction;
  fileType: ShareFileType;
  format: ShareFormat;
  email?: string;
}

// Транспорт запроса отправки файла по почте.
export interface SendMeetingShareEmailRequest {
  meetingId?: string;
  fileType: ShareFileType;
  format: ShareFormat;
  email: string;
}

// Транспорт запроса скачивания файла.
export interface DownloadMeetingShareRequest {
  meetingId?: string;
  meetingTitle?: string;
  fileType: ShareFileType;
  format: ShareFormat;
}

// База для итогового плана отправки действия.
interface ShareMeetingDialogSubmitPlanBase {
  action: ShareAction;
  payload: ShareMeetingDialogPayload;
  toastKeys: ShareMeetingDialogToastKeys;
}

export interface ShareMeetingDialogEmailSubmitPlan extends ShareMeetingDialogSubmitPlanBase {
  action: 'email';
  request: SendMeetingShareEmailRequest;
}

// План действия "скачать".
export interface ShareMeetingDialogDownloadSubmitPlan extends ShareMeetingDialogSubmitPlanBase {
  action: 'download';
  request: DownloadMeetingShareRequest;
}

export type ShareMeetingDialogSubmitPlan =
  | ShareMeetingDialogEmailSubmitPlan
  | ShareMeetingDialogDownloadSubmitPlan;

export type ShareMeetingDialogDefaultValues = Partial<
  Pick<ShareMeetingDialogPayload, 'action' | 'fileType' | 'format' | 'email'>
>;

// Публичный контракт диалога шеринга встречи.
export interface ShareMeetingDialogProps {
  trigger: React.ReactNode;
  meetingId?: string;
  meetingTitle?: string;
  defaultValues?: ShareMeetingDialogDefaultValues;
  onSendEmail?: (payload: ShareMeetingDialogPayload) => void;
  onDownload?: (payload: ShareMeetingDialogPayload) => void;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}
