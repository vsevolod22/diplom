import type { Store } from '../store';

type EditableStateStore = Pick<Store, 'getState' | 'setState'>;

interface ValueRef {
  current: string;
}

export function beginEditableSession(
  store: EditableStateStore,
  previousValueRef: ValueRef,
  onEdit?: () => void,
): void {
  previousValueRef.current = store.getState().value;
  store.setState('editing', true);
  onEdit?.();
}

export function cancelEditableSession(
  store: EditableStateStore,
  previousValueRef: ValueRef,
  onCancel?: () => void,
): void {
  store.setState('value', previousValueRef.current);
  store.setState('editing', false);
  onCancel?.();
}

export function submitEditableSession(
  store: EditableStateStore,
  nextValue: string,
  onSubmit?: (value: string) => void,
): void {
  store.setState('value', nextValue);
  store.setState('editing', false);
  onSubmit?.(nextValue);
}
