export const SUPPORTED_AUDIO_FORMATS = ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'wma'] as const;
export const SUPPORTED_VIDEO_FORMATS = ['mp4', 'mov', 'mkv', 'avi', 'webm', 'flv'] as const;

export type UploadMediaFormat =
  | (typeof SUPPORTED_AUDIO_FORMATS)[number]
  | (typeof SUPPORTED_VIDEO_FORMATS)[number];

const MIME_TO_EXTENSION: Record<string, UploadMediaFormat> = {
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'audio/aac': 'aac',
  'audio/x-m4a': 'm4a',
  'audio/mp4': 'm4a',
  'audio/x-ms-wma': 'wma',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/x-msvideo': 'avi',
  'video/webm': 'webm',
  'video/x-flv': 'flv',
};

const AUDIO_SET = new Set<UploadMediaFormat>(SUPPORTED_AUDIO_FORMATS);
const VIDEO_SET = new Set<UploadMediaFormat>(SUPPORTED_VIDEO_FORMATS);

const resolveExtension = (file: File): UploadMediaFormat | null => {
  const nameExt = file.name?.toLowerCase().split('.').pop();
  if (
    nameExt &&
    (AUDIO_SET.has(nameExt as UploadMediaFormat) || VIDEO_SET.has(nameExt as UploadMediaFormat))
  ) {
    return nameExt as UploadMediaFormat;
  }
  const mimeExt = MIME_TO_EXTENSION[file.type];
  return mimeExt ?? null;
};

export const detectMediaAttributes = (
  file: File,
): { mediaFormat?: UploadMediaFormat } => {
  const extension = resolveExtension(file);
  if (extension && VIDEO_SET.has(extension)) {
    return { mediaFormat: extension };
  }
  if (extension && AUDIO_SET.has(extension)) {
    return { mediaFormat: extension };
  }

  return { mediaFormat: undefined };
};
