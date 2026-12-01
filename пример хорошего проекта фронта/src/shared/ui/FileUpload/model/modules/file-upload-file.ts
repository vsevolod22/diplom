import {
  FileArchiveIcon,
  FileAudioIcon,
  FileCodeIcon,
  FileCogIcon,
  FileIcon,
  FileTextIcon,
  FileVideoIcon,
} from 'lucide-react';
import * as React from 'react';

const TEXT_FILE_EXTENSIONS = new Set(['txt', 'md', 'rtf', 'pdf']);
const CODE_FILE_EXTENSIONS = new Set([
  'html',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'json',
  'xml',
  'php',
  'py',
  'rb',
  'java',
  'c',
  'cpp',
  'cs',
]);
const ARCHIVE_FILE_EXTENSIONS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2']);
const APPLICATION_FILE_EXTENSIONS = new Set(['exe', 'msi', 'app', 'apk', 'deb', 'rpm']);

type FileDescriptor = Pick<File, 'name' | 'type'>;

export function parseAcceptedFileTypes(accept?: string): string[] | null {
  if (!accept) {
    return null;
  }

  const acceptTypes = accept
    .split(',')
    .map((acceptType) => acceptType.trim())
    .filter(Boolean);

  return acceptTypes.length > 0 ? acceptTypes : null;
}

function resolveFileExtensionWithDot(fileName: string): string {
  return `.${fileName.split('.').pop() ?? ''}`;
}

export function isFileTypeAccepted(file: FileDescriptor, acceptTypes: string[] | null): boolean {
  if (!acceptTypes) {
    return true;
  }

  const fileType = file.type;
  const fileExtension = resolveFileExtensionWithDot(file.name);

  return acceptTypes.some((acceptType) => {
    if (acceptType === fileType || acceptType === fileExtension) {
      return true;
    }

    return acceptType.includes('/*') && fileType.startsWith(acceptType.replace('/*', '/'));
  });
}

export function formatFileUploadBytes(bytes: number): string {
  if (bytes === 0) {
    return '0 B';
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.floor(Math.log(bytes) / Math.log(1024));

  return `${(bytes / 1024 ** unitIndex).toFixed(unitIndex ? 1 : 0)} ${units[unitIndex]}`;
}

export function getFileUploadIcon(file: FileDescriptor): React.ReactNode {
  const fileType = file.type;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (fileType.startsWith('video/')) {
    return React.createElement(FileVideoIcon);
  }

  if (fileType.startsWith('audio/')) {
    return React.createElement(FileAudioIcon);
  }

  if (fileType.startsWith('text/') || TEXT_FILE_EXTENSIONS.has(extension)) {
    return React.createElement(FileTextIcon);
  }

  if (CODE_FILE_EXTENSIONS.has(extension)) {
    return React.createElement(FileCodeIcon);
  }

  if (ARCHIVE_FILE_EXTENSIONS.has(extension)) {
    return React.createElement(FileArchiveIcon);
  }

  if (APPLICATION_FILE_EXTENSIONS.has(extension) || fileType.startsWith('application/')) {
    return React.createElement(FileCogIcon);
  }

  return React.createElement(FileIcon);
}
