export type AdminSupportAttachmentPreviewAction = 'dialog' | 'new-tab';

export type AdminSupportAttachmentPreviewKind =
  | 'image'
  | 'markdown'
  | 'office'
  | 'pdf'
  | 'text'
  | 'video'
  | 'media'
  | 'unsupported';

export interface AdminSupportAttachmentPreviewDescriptor {
  action: AdminSupportAttachmentPreviewAction;
  kind: AdminSupportAttachmentPreviewKind;
  label: string;
  previewUrl: string;
  sourceType?: string;
}

interface AdminSupportAttachmentPreviewParams {
  contentType?: string | null;
  fileName: string;
  fileUrl: string;
}

const MICROSOFT_OFFICE_VIEWER_URL = 'https://view.officeapps.live.com/op/embed.aspx?src=';

const MICROSOFT_OFFICE_EXTENSIONS = new Set([
  'doc',
  'docm',
  'docx',
  'dot',
  'dotm',
  'dotx',
  'odp',
  'ods',
  'odt',
  'pot',
  'potm',
  'potx',
  'pps',
  'ppsm',
  'ppsx',
  'ppt',
  'pptm',
  'pptx',
  'rtf',
  'xls',
  'xlsb',
  'xlsm',
  'xlsx',
  'xlt',
  'xltm',
  'xltx',
]);

const MICROSOFT_OFFICE_MIME_TYPES = new Set([
  'application/msword',
  'application/rtf',
  'application/vnd.ms-excel',
  'application/vnd.ms-excel.sheet.binary.macroenabled.12',
  'application/vnd.ms-excel.sheet.macroenabled.12',
  'application/vnd.ms-excel.template.macroenabled.12',
  'application/vnd.ms-powerpoint',
  'application/vnd.ms-powerpoint.presentation.macroenabled.12',
  'application/vnd.ms-powerpoint.slideshow.macroenabled.12',
  'application/vnd.ms-powerpoint.template.macroenabled.12',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
  'application/vnd.openxmlformats-officedocument.presentationml.template',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.template',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
]);

const TEXT_PREVIEW_MIME_TYPES = new Set([
  'application/json',
  'application/xml',
  'application/x-yaml',
  'application/yaml',
  'text/csv',
]);

const IMAGE_EXTENSIONS = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp']);
const VIDEO_EXTENSION_MIME_TYPES: Record<string, string> = {
  '3gp': 'video/3gpp',
  avi: 'video/x-msvideo',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  ogv: 'video/ogg',
  webm: 'video/webm',
};
const AUDIO_EXTENSIONS = new Set(['aac', 'flac', 'm4a', 'mp3', 'ogg', 'wav']);
const MARKDOWN_EXTENSIONS = new Set(['markdown', 'md']);
const TEXT_EXTENSIONS = new Set(['csv', 'json', 'log', 'md', 'txt', 'xml', 'yaml', 'yml']);
const VIDEO_EXTENSIONS = new Set(Object.keys(VIDEO_EXTENSION_MIME_TYPES));

const getNormalizedMimeType = (contentType?: string | null) =>
  contentType?.split(';')[0]?.trim().toLowerCase() ?? '';

const getFileNameSegment = (value: string) => {
  const withoutHash = value.split('#')[0] ?? '';
  const withoutSearch = withoutHash.split('?')[0] ?? '';
  const segment = withoutSearch.split('/').pop() ?? withoutSearch;

  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const getExtensionFromValue = (value: string) => {
  const fileNameSegment = getFileNameSegment(value).trim().toLowerCase();
  const dotIndex = fileNameSegment.lastIndexOf('.');

  if (dotIndex <= 0 || dotIndex === fileNameSegment.length - 1) {
    return null;
  }

  return fileNameSegment.slice(dotIndex + 1);
};

export const getAdminSupportAttachmentExtension = (fileName: string, fileUrl: string) =>
  getExtensionFromValue(fileName) ?? getExtensionFromValue(fileUrl);

export const formatAdminSupportAttachmentTypeLabel = ({
  contentType,
  fileName,
  fileUrl,
}: AdminSupportAttachmentPreviewParams) => {
  const normalizedContentType = contentType?.trim();

  if (normalizedContentType) {
    return normalizedContentType;
  }

  const extension = getAdminSupportAttachmentExtension(fileName, fileUrl);

  return extension ? extension.toUpperCase() : 'Файл';
};

export const buildAdminSupportOfficePreviewUrl = (fileUrl: string) =>
  `${MICROSOFT_OFFICE_VIEWER_URL}${encodeURIComponent(fileUrl)}`;

const resolveAdminSupportVideoMimeType = (normalizedMimeType: string, extension: string | null) => {
  if (normalizedMimeType.startsWith('video/')) {
    return normalizedMimeType;
  }

  if (extension && VIDEO_EXTENSION_MIME_TYPES[extension]) {
    return VIDEO_EXTENSION_MIME_TYPES[extension];
  }

  return 'video/mp4';
};

export const resolveAdminSupportAttachmentPreview = ({
  contentType,
  fileName,
  fileUrl,
}: AdminSupportAttachmentPreviewParams): AdminSupportAttachmentPreviewDescriptor => {
  const normalizedMimeType = getNormalizedMimeType(contentType);
  const extension = getAdminSupportAttachmentExtension(fileName, fileUrl);

  if (normalizedMimeType.startsWith('video/') || Boolean(extension && VIDEO_EXTENSIONS.has(extension))) {
    return {
      action: 'dialog',
      kind: 'video',
      label: 'Предпросмотр видео',
      previewUrl: fileUrl,
      sourceType: resolveAdminSupportVideoMimeType(normalizedMimeType, extension),
    };
  }

  if (normalizedMimeType.startsWith('audio/') || Boolean(extension && AUDIO_EXTENSIONS.has(extension))) {
    return {
      action: 'new-tab',
      kind: 'media',
      label: 'Открыть медиа',
      previewUrl: fileUrl,
    };
  }

  if (normalizedMimeType.startsWith('image/') || Boolean(extension && IMAGE_EXTENSIONS.has(extension))) {
    return {
      action: 'dialog',
      kind: 'image',
      label: 'Предпросмотр изображения',
      previewUrl: fileUrl,
    };
  }

  if (normalizedMimeType === 'application/pdf' || extension === 'pdf') {
    return {
      action: 'dialog',
      kind: 'pdf',
      label: 'Предпросмотр PDF',
      previewUrl: fileUrl,
    };
  }

  if (
    MICROSOFT_OFFICE_MIME_TYPES.has(normalizedMimeType) ||
    normalizedMimeType.includes('officedocument') ||
    Boolean(extension && MICROSOFT_OFFICE_EXTENSIONS.has(extension))
  ) {
    return {
      action: 'dialog',
      kind: 'office',
      label: 'Предпросмотр Office',
      previewUrl: buildAdminSupportOfficePreviewUrl(fileUrl),
    };
  }

  if (
    normalizedMimeType === 'text/markdown' ||
    normalizedMimeType === 'text/x-markdown' ||
    Boolean(extension && MARKDOWN_EXTENSIONS.has(extension))
  ) {
    return {
      action: 'dialog',
      kind: 'markdown',
      label: 'Предпросмотр Markdown',
      previewUrl: fileUrl,
    };
  }

  if (
    normalizedMimeType.startsWith('text/') ||
    TEXT_PREVIEW_MIME_TYPES.has(normalizedMimeType) ||
    Boolean(extension && TEXT_EXTENSIONS.has(extension))
  ) {
    return {
      action: 'dialog',
      kind: 'text',
      label: 'Предпросмотр текста',
      previewUrl: fileUrl,
    };
  }

  return {
    action: 'new-tab',
    kind: 'unsupported',
    label: 'Открыть файл',
    previewUrl: fileUrl,
  };
};
