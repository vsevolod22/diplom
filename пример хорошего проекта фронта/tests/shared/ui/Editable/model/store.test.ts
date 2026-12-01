import type * as React from 'react';
import { describe, expect, jest, test } from '@jest/globals';
import { createStore, type StoreState } from '../../../../../src/shared/ui/Editable/model/store';

const toListenersRef = () => ({ current: new Set<() => void>() } as React.RefObject<Set<() => void>>);
const toStateRef = (state: StoreState | null) => ({ current: state } as React.RefObject<StoreState>);

describe('Editable store module', () => {
  test('createStore updates value/editing, runs callbacks and notifies subscribers', () => {
    const listenersRef = toListenersRef();
    const stateRef = toStateRef({ value: 'draft', editing: false });

    const onValueChange = jest.fn<(value: string) => void>();
    const onEditingChange = jest.fn<(editing: boolean) => void>();

    const store = createStore(listenersRef, stateRef, onValueChange, onEditingChange);
    const subscriber = jest.fn();

    const unsubscribe = store.subscribe(subscriber);

    store.setState('value', 'published');
    store.setState('editing', true);

    expect(store.getState()).toEqual({ value: 'published', editing: true });
    expect(onValueChange).toHaveBeenCalledWith('published');
    expect(onEditingChange).toHaveBeenCalledWith(true);
    expect(subscriber).toHaveBeenCalledTimes(2);

    unsubscribe();
    store.setState('value', 'final');

    expect(subscriber).toHaveBeenCalledTimes(2);
    expect(onValueChange).toHaveBeenLastCalledWith('final');
  });

  test('createStore does not notify when state value is unchanged', () => {
    const listenersRef = toListenersRef();
    const stateRef = toStateRef({ value: 'same', editing: false });
    const store = createStore(listenersRef, stateRef);
    const subscriber = jest.fn();

    store.subscribe(subscriber);
    store.setState('value', 'same');
    store.setState('editing', false);

    expect(subscriber).not.toHaveBeenCalled();
  });

  test('createStore returns default snapshot when state ref is empty', () => {
    const listenersRef = toListenersRef();
    const stateRef = toStateRef(null);
    const store = createStore(listenersRef, stateRef);

    expect(store.getState()).toEqual({ value: '', editing: false });
  });
});
