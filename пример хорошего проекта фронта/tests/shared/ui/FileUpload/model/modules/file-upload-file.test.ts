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
import { describe, expect, test } from '@jest/globals';
import {
  formatFileUploadBytes,
  getFileUploadIcon,
  isFileTypeAccepted,
  parseAcceptedFileTypes,
} from '@/shared/ui/FileUpload/model/modules/file-upload-file';

function createFile(name: string, type: string): File {
  return { name, type } as File;
}

describe('file-upload-file helpers', () => {
  test('parseAcceptedFileTypes normalizes accept string', () => {
    expect(parseAcceptedFileTypes(undefined)).toBeNull();
    expect(parseAcceptedFileTypes('')).toBeNull();
    expect(parseAcceptedFileTypes('image/*, .pdf, application/json')).toEqual([
      'image/*',
      '.pdf',
      'application/json',
    ]);
  });

  test('isFileTypeAccepted supports mime, extension and wildcard entries', () => {
    const acceptTypes = parseAcceptedFileTypes('image/*,.pdf,application/json');
    expect(isFileTypeAccepted(createFile('cover.png', 'image/png'), acceptTypes)).toBe(true);
    expect(isFileTypeAccepted(createFile('spec.pdf', 'application/octet-stream'), acceptTypes)).toBe(true);
    expect(isFileTypeAccepted(createFile('payload.json', 'application/json'), acceptTypes)).toBe(true);
    expect(isFileTypeAccepted(createFile('notes.txt', 'text/plain'), acceptTypes)).toBe(false);
  });

  test('formatFileUploadBytes keeps human-readable precision', () => {
    expect(formatFileUploadBytes(0)).toBe('0 B');
    expect(formatFileUploadBytes(1024)).toBe('1.0 KB');
    expect(formatFileUploadBytes(1536)).toBe('1.5 KB');
  });

  test('getFileUploadIcon resolves icon by file type and extension', () => {
    expect((getFileUploadIcon(createFile('video.mp4', 'video/mp4')) as React.ReactElement).type).toBe(
      FileVideoIcon,
    );
    expect((getFileUploadIcon(createFile('audio.mp3', 'audio/mpeg')) as React.ReactElement).type).toBe(
      FileAudioIcon,
    );
    expect((getFileUploadIcon(createFile('notes.txt', 'text/plain')) as React.ReactElement).type).toBe(
      FileTextIcon,
    );
    expect((getFileUploadIcon(createFile('index.ts', '')) as React.ReactElement).type).toBe(
      FileCodeIcon,
    );
    expect((getFileUploadIcon(createFile('archive.zip', '')) as React.ReactElement).type).toBe(
      FileArchiveIcon,
    );
    expect((getFileUploadIcon(createFile('setup.exe', '')) as React.ReactElement).type).toBe(FileCogIcon);
    expect((getFileUploadIcon(createFile('unknown.bin', 'application/octet-stream')) as React.ReactElement).type)
      .toBe(FileCogIcon);
    expect((getFileUploadIcon(createFile('plain.abc', '')) as React.ReactElement).type).toBe(FileIcon);
  });
});
