export type AvatarImageType = 'png' | 'jpg' | 'jpeg' | 'gif';

type AvatarUploadMessageKey =
  | 'messages.avatar_file_size_exceeds_5mb'
  | 'messages.avatar_invalid_format_or_too_large'
  | 'messages.avatar_upload_error';

export type { AvatarUploadMessageKey };

const AVATAR_UPLOAD_ERROR_HINTS = [
  '413',
  'too large',
  'payload too large',
  'request entity too large',
  'content too large',
  'content to large',
] as const;

const AVATAR_IMAGE_TYPES = ['png', 'jpg', 'jpeg', 'gif'] as const satisfies readonly AvatarImageType[];

export { AVATAR_UPLOAD_ERROR_HINTS, AVATAR_IMAGE_TYPES };
