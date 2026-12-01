import { describe, expect, jest, test } from '@jest/globals';
import { createStore } from '@/shared/ui/FileUpload/model/store';

function createMockFile(name: string, type = 'text/plain'): File {
  return { name, type, size: 1024 } as File;
}

describe('FileUpload store module', () => {
  test('createStore handles add/remove/clear flows and notifies value changes', () => {
    const listeners = new Set<() => void>();
    const files = new Map<File, { file: File; progress: number; status: 'idle' | 'uploading' | 'error' | 'success' }>();
    const urlCache = new WeakMap<File, string>();
    const onValueChange = jest.fn<(files: File[]) => void>();
    const subscriber = jest.fn();
    const revokeSpy = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const reportFile = createMockFile('report.pdf', 'application/pdf');
    const imageFile = createMockFile('avatar.png', 'image/png');

    const store = createStore(listeners, files, urlCache, false, onValueChange);
    store.subscribe(subscriber);

    store.dispatch({ type: 'ADD_FILES', files: [reportFile, imageFile] });
    expect(store.getState().files.size).toBe(2);
    expect(onValueChange).toHaveBeenLastCalledWith([reportFile, imageFile]);

    store.dispatch({ type: 'SET_PROGRESS', file: reportFile, progress: 45 });
    expect(store.getState().files.get(reportFile)?.status).toBe('uploading');
    expect(store.getState().files.get(reportFile)?.progress).toBe(45);

    urlCache.set(imageFile, 'blob:image');
    store.dispatch({ type: 'REMOVE_FILE', file: imageFile });
    expect(store.getState().files.size).toBe(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:image');
    expect(onValueChange).toHaveBeenLastCalledWith([reportFile]);

    store.dispatch({ type: 'CLEAR' });
    expect(store.getState().files.size).toBe(0);
    expect(store.getState().invalid).toBe(false);
    expect(onValueChange).toHaveBeenLastCalledWith([]);
    expect(subscriber).toHaveBeenCalledTimes(4);

    revokeSpy.mockRestore();
  });

  test('createStore keeps incoming files in sync for controlled mode', () => {
    const listeners = new Set<() => void>();
    const files = new Map<File, { file: File; progress: number; status: 'idle' | 'uploading' | 'error' | 'success' }>();
    const urlCache = new WeakMap<File, string>();
    const store = createStore(listeners, files, urlCache, false);

    const first = createMockFile('first.txt');
    const second = createMockFile('second.txt');

    store.dispatch({ type: 'SET_FILES', files: [first, second] });
    expect(Array.from(store.getState().files.keys())).toEqual([first, second]);

    store.dispatch({ type: 'SET_FILES', files: [second] });
    expect(Array.from(store.getState().files.keys())).toEqual([second]);
    expect(store.getState().files.get(second)?.status).toBe('idle');
  });
});
