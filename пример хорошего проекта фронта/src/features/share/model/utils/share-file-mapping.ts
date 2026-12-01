import type { ShareEmailDTOFileFormatEnumKey, ShareEmailDTOFileNameEnumKey } from '@/shared/api/kubb/types';
import type { ShareFileType, ShareFormat } from '../types/types';

// Соответствие UI-значений типам файла в API-контракте.
const FILE_NAME_MAP = {
  transcript: 'transcribe',
  summary: 'summary',
  todo: 'to-do',
  all: 'all',
} as const satisfies Record<ShareFileType, ShareEmailDTOFileNameEnumKey>;

// Соответствие UI-форматов значениям формата в API-контракте.
const FILE_FORMAT_MAP = {
  txt: 'txt',
  pdf: 'pdf',
  docx: 'docx',
  markdown: 'markdown',
} as const satisfies Record<ShareFormat, ShareEmailDTOFileFormatEnumKey>;

// Преобразует тип содержимого из формы в transport-значение API.
export const resolveShareFileName = (fileType: ShareFileType): ShareEmailDTOFileNameEnumKey =>
  FILE_NAME_MAP[fileType];

// Преобразует формат из формы в transport-значение API.
export const resolveShareFileFormat = (format: ShareFormat): ShareEmailDTOFileFormatEnumKey =>
  FILE_FORMAT_MAP[format];
