export type EditableTriggerMode = 'click' | 'dblclick' | 'focus';

interface EditableAccessState {
  disabled?: boolean;
  readOnly?: boolean;
}

export function isEditableInteractionBlocked({ disabled, readOnly }: EditableAccessState): boolean {
  return Boolean(disabled || readOnly);
}

export function shouldHandleEditableTrigger(
  triggerMode: EditableTriggerMode,
  eventMode: EditableTriggerMode,
  isDefaultPrevented: boolean,
): boolean {
  return !isDefaultPrevented && triggerMode === eventMode;
}

export function shouldRenderEditablePreview(editing: boolean, readOnly?: boolean): boolean {
  return !editing && !readOnly;
}

export function shouldRenderEditableControl(editing: boolean, readOnly?: boolean): boolean {
  return editing || Boolean(readOnly);
}

export type EditableInputKeyAction = 'none' | 'cancel' | 'submit';

export function getEditableInputKeyAction(key: string): EditableInputKeyAction {
  if (key === 'Escape') return 'cancel';
  if (key === 'Enter') return 'submit';
  return 'none';
}

const EDITABLE_ACTION_SELECTORS = ['[data-slot="editable-trigger"]', '[data-slot="editable-cancel"]'] as const;

export function isEditableActionElement(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }

  return EDITABLE_ACTION_SELECTORS.some((selector) => Boolean(target.closest(selector)));
}

export function shouldSubmitEditableOnBlur(relatedTarget: EventTarget | null): boolean {
  return !isEditableActionElement(relatedTarget);
}
