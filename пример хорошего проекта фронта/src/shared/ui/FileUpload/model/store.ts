import * as React from 'react';

const ROOT_NAME = 'FileUpload';

export interface FileState {
  file: File;
  progress: number;
  error?: string;
  status: 'idle' | 'uploading' | 'error' | 'success';
}

export interface StoreState {
  files: Map<File, FileState>;
  dragOver: boolean;
  invalid: boolean;
}

export type StoreAction =
  | { type: 'ADD_FILES'; files: File[] }
  | { type: 'SET_FILES'; files: File[] }
  | { type: 'SET_PROGRESS'; file: File; progress: number }
  | { type: 'SET_SUCCESS'; file: File }
  | { type: 'SET_ERROR'; file: File; error: string }
  | { type: 'REMOVE_FILE'; file: File }
  | { type: 'SET_DRAG_OVER'; dragOver: boolean }
  | { type: 'SET_INVALID'; invalid: boolean }
  | { type: 'CLEAR' };

export interface Store {
  getState: () => StoreState;
  dispatch: (action: StoreAction) => void;
  subscribe: (listener: () => void) => () => void;
}

function createIdleFileState(file: File): FileState {
  return {
    file,
    progress: 0,
    status: 'idle',
  };
}

function toFileList(files: Map<File, FileState>): File[] {
  return Array.from(files.values()).map((fileState) => fileState.file);
}

function revokeCachedObjectUrl(urlCache: WeakMap<File, string>, file: File): void {
  const cachedUrl = urlCache.get(file);
  if (!cachedUrl) {
    return;
  }

  URL.revokeObjectURL(cachedUrl);
  urlCache.delete(file);
}

function reducer(
  state: StoreState,
  action: StoreAction,
  files: Map<File, FileState>,
  urlCache: WeakMap<File, string>,
  onValueChange?: (files: File[]) => void,
): StoreState {
  switch (action.type) {
    case 'ADD_FILES': {
      for (const file of action.files) {
        files.set(file, createIdleFileState(file));
      }

      onValueChange?.(toFileList(files));
      return { ...state, files };
    }

    case 'SET_FILES': {
      const newFileSet = new Set(action.files);
      for (const existingFile of files.keys()) {
        if (!newFileSet.has(existingFile)) {
          files.delete(existingFile);
        }
      }

      for (const file of action.files) {
        if (!files.has(file)) {
          files.set(file, createIdleFileState(file));
        }
      }

      return { ...state, files };
    }

    case 'SET_PROGRESS': {
      const fileState = files.get(action.file);
      if (fileState) {
        files.set(action.file, {
          ...fileState,
          progress: action.progress,
          status: 'uploading',
        });
      }

      return { ...state, files };
    }

    case 'SET_SUCCESS': {
      const fileState = files.get(action.file);
      if (fileState) {
        files.set(action.file, {
          ...fileState,
          progress: 100,
          status: 'success',
        });
      }

      return { ...state, files };
    }

    case 'SET_ERROR': {
      const fileState = files.get(action.file);
      if (fileState) {
        files.set(action.file, {
          ...fileState,
          error: action.error,
          status: 'error',
        });
      }

      return { ...state, files };
    }

    case 'REMOVE_FILE': {
      revokeCachedObjectUrl(urlCache, action.file);
      files.delete(action.file);
      onValueChange?.(toFileList(files));

      return { ...state, files };
    }

    case 'SET_DRAG_OVER':
      return { ...state, dragOver: action.dragOver };

    case 'SET_INVALID':
      return { ...state, invalid: action.invalid };

    case 'CLEAR': {
      for (const file of files.keys()) {
        revokeCachedObjectUrl(urlCache, file);
      }

      files.clear();
      onValueChange?.([]);

      return { ...state, files, invalid: false };
    }

    default:
      return state;
  }
}

export function createStore(
  listeners: Set<() => void>,
  files: Map<File, FileState>,
  urlCache: WeakMap<File, string>,
  invalid: boolean,
  onValueChange?: (files: File[]) => void,
): Store {
  let state: StoreState = {
    files,
    dragOver: false,
    invalid,
  };

  return {
    getState: () => state,
    dispatch: (action) => {
      state = reducer(state, action, files, urlCache, onValueChange);
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useLazyRef<T>(fn: () => T) {
  const ref = React.useRef<T | null>(null);

  if (ref.current === null) {
    ref.current = fn();
  }

  return ref as React.RefObject<T>;
}

export const StoreContext = React.createContext<Store | null>(null);

export function useStoreContext(consumerName: string): Store {
  const context = React.useContext(StoreContext);
  if (!context) {
    throw new Error(`\`${consumerName}\` must be used within \`${ROOT_NAME}\``);
  }

  return context;
}

export function useStore<T>(selector: (state: StoreState) => T): T {
  const store = useStoreContext('useStore');
  const lastValueRef = useLazyRef<{ value: T; state: StoreState } | null>(() => null);

  const getSnapshot = React.useCallback(() => {
    const state = store.getState();
    const previousValue = lastValueRef.current;

    if (previousValue && previousValue.state === state) {
      return previousValue.value;
    }

    const nextValue = selector(state);
    lastValueRef.current = { value: nextValue, state };

    return nextValue;
  }, [store, selector, lastValueRef]);

  return React.useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
