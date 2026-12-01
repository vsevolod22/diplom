import { describe, expect, jest, test } from '@jest/globals';
import {
  assignFilesToInput,
  extractClipboardFiles,
} from '@/shared/ui/FileUpload/model/modules/file-upload-transfer';

function createFile(name: string, type = 'text/plain'): File {
  return { name, type } as File;
}

describe('file-upload-transfer helpers', () => {
  test('assignFilesToInput returns false when input or DataTransfer is unavailable', () => {
    const originalDataTransfer = (globalThis as { DataTransfer?: typeof DataTransfer }).DataTransfer;

    try {
      delete (globalThis as { DataTransfer?: typeof DataTransfer }).DataTransfer;
      expect(assignFilesToInput(null, [createFile('a.txt')])).toBe(false);

      const inputElement = {
        files: null,
        dispatchEvent: jest.fn(),
      } as unknown as HTMLInputElement;

      expect(assignFilesToInput(inputElement, [createFile('a.txt')])).toBe(false);
      expect(inputElement.dispatchEvent).not.toHaveBeenCalled();
    } finally {
      if (originalDataTransfer) {
        (globalThis as { DataTransfer?: typeof DataTransfer }).DataTransfer = originalDataTransfer;
      }
    }
  });

  test('assignFilesToInput writes generated file list and dispatches change event', () => {
    const originalDataTransfer = (globalThis as { DataTransfer?: typeof DataTransfer }).DataTransfer;
    const files = [createFile('first.txt'), createFile('second.txt')];

    class FakeDataTransfer {
      private readonly innerFiles: File[] = [];

      public readonly items = {
        add: (file: File) => {
          this.innerFiles.push(file);
        },
      };

      get files(): FileList {
        return this.innerFiles as unknown as FileList;
      }
    }

    (globalThis as { DataTransfer?: typeof DataTransfer }).DataTransfer =
      FakeDataTransfer as unknown as typeof DataTransfer;

    try {
      const inputElement = {
        files: null,
        dispatchEvent: jest.fn(),
      } as unknown as HTMLInputElement;

      expect(assignFilesToInput(inputElement, files)).toBe(true);
      expect(Array.from(inputElement.files ?? [])).toEqual(files);
      expect(inputElement.dispatchEvent).toHaveBeenCalledTimes(1);
      expect((inputElement.dispatchEvent as jest.Mock).mock.calls[0][0]).toBeInstanceOf(Event);
    } finally {
      if (originalDataTransfer) {
        (globalThis as { DataTransfer?: typeof DataTransfer }).DataTransfer = originalDataTransfer;
      } else {
        delete (globalThis as { DataTransfer?: typeof DataTransfer }).DataTransfer;
      }
    }
  });

  test('extractClipboardFiles keeps only file-kind items with non-null files', () => {
    const selectedFile = createFile('screenshot.png', 'image/png');
    const items = {
      0: {
        kind: 'string',
        getAsFile: () => null,
      },
      1: {
        kind: 'file',
        getAsFile: () => selectedFile,
      },
      2: {
        kind: 'file',
        getAsFile: () => null,
      },
      length: 3,
    } as unknown as DataTransferItemList;

    expect(extractClipboardFiles(undefined)).toEqual([]);
    expect(extractClipboardFiles(items)).toEqual([selectedFile]);
  });
});
