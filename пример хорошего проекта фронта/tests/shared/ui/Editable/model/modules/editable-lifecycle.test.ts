import { describe, expect, jest, test } from '@jest/globals';
import {
  beginEditableSession,
  cancelEditableSession,
  submitEditableSession,
} from '@/shared/ui/Editable/model/modules/editable-lifecycle';

interface StoreState {
  value: string;
  editing: boolean;
}

function createStore(initialState: StoreState) {
  const state: StoreState = { ...initialState };

  return {
    getState: () => state,
    setState: jest.fn(<K extends keyof StoreState>(key: K, value: StoreState[K]) => {
      state[key] = value;
    }),
  };
}

describe('editable lifecycle helpers', () => {
  test('beginEditableSession stores previous value and enables editing', () => {
    const store = createStore({ value: 'draft', editing: false });
    const previousValueRef = { current: '' };
    const onEdit = jest.fn();

    beginEditableSession(store, previousValueRef, onEdit);

    expect(previousValueRef.current).toBe('draft');
    expect(store.setState).toHaveBeenCalledWith('editing', true);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  test('cancelEditableSession restores previous value and disables editing', () => {
    const store = createStore({ value: 'next', editing: true });
    const previousValueRef = { current: 'initial' };
    const onCancel = jest.fn();

    cancelEditableSession(store, previousValueRef, onCancel);

    expect(store.setState).toHaveBeenNthCalledWith(1, 'value', 'initial');
    expect(store.setState).toHaveBeenNthCalledWith(2, 'editing', false);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test('submitEditableSession stores submitted value and completes editing', () => {
    const store = createStore({ value: 'draft', editing: true });
    const onSubmit = jest.fn<(value: string) => void>();

    submitEditableSession(store, 'published', onSubmit);

    expect(store.setState).toHaveBeenNthCalledWith(1, 'value', 'published');
    expect(store.setState).toHaveBeenNthCalledWith(2, 'editing', false);
    expect(onSubmit).toHaveBeenCalledWith('published');
  });
});
