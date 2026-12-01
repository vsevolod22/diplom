import type { ShareAction, ShareFileType, ShareFormat, ShareMeetingDialogToastKeys } from '../types/types';

// Варианты пользовательского действия в форме.
export const ACTION_OPTIONS = [{ value: 'email' }, { value: 'download' }] as const satisfies ReadonlyArray<{
  value: ShareAction;
}>;

// Варианты типа экспортируемого содержимого.
export const FILE_TYPE_OPTIONS = [
  { value: 'transcript' },
  { value: 'summary' },
  { value: 'todo' },
  { value: 'all' },
] as const satisfies ReadonlyArray<{ value: ShareFileType }>;

// Варианты формата файла.
export const FORMAT_OPTIONS = [
  { value: 'txt' },
  { value: 'pdf' },
  { value: 'docx' },
  { value: 'markdown' },
] as const satisfies ReadonlyArray<{ value: ShareFormat }>;

// Ключи тостов для действия "отправить по почте".
export const EMAIL_TOAST_KEYS: ShareMeetingDialogToastKeys = {
  loading: 'toast.sending',
  success: 'toast.email_success',
  error: 'toast.email_error',
};

// Ключи тостов для действия "скачать".
export const DOWNLOAD_TOAST_KEYS: ShareMeetingDialogToastKeys = {
  loading: 'toast.downloading',
  success: 'toast.download_success',
  error: 'toast.download_error',
};
