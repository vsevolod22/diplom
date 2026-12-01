import { describe, expect, test } from '@jest/globals';
import {
  getEditableInputKeyAction,
  isEditableActionElement,
  isEditableInteractionBlocked,
  shouldHandleEditableTrigger,
  shouldRenderEditableControl,
  shouldRenderEditablePreview,
  shouldSubmitEditableOnBlur,
} from '../../../../../../src/shared/ui/Editable/model/modules/editable-interactions';

describe('Editable interaction helpers', () => {
  test('trigger helper only allows matching mode without prevented default', () => {
    expect(shouldHandleEditableTrigger('click', 'click', false)).toBe(true);
    expect(shouldHandleEditableTrigger('click', 'dblclick', false)).toBe(false);
    expect(shouldHandleEditableTrigger('focus', 'focus', true)).toBe(false);
  });

  test('render helpers keep preview/control visibility contract', () => {
    expect(shouldRenderEditablePreview(false, false)).toBe(true);
    expect(shouldRenderEditablePreview(true, false)).toBe(false);
    expect(shouldRenderEditablePreview(false, true)).toBe(false);

    expect(shouldRenderEditableControl(true, false)).toBe(true);
    expect(shouldRenderEditableControl(false, true)).toBe(true);
    expect(shouldRenderEditableControl(false, false)).toBe(false);
  });

  test('interaction and key helpers resolve blocked states and actions', () => {
    expect(isEditableInteractionBlocked({ disabled: true, readOnly: false })).toBe(true);
    expect(isEditableInteractionBlocked({ disabled: false, readOnly: true })).toBe(true);
    expect(isEditableInteractionBlocked({ disabled: false, readOnly: false })).toBe(false);

    expect(getEditableInputKeyAction('Escape')).toBe('cancel');
    expect(getEditableInputKeyAction('Enter')).toBe('submit');
    expect(getEditableInputKeyAction('Tab')).toBe('none');
  });

  test('blur helper skips submit for editable action controls', () => {
    const originalHTMLElement = (globalThis as { HTMLElement?: unknown }).HTMLElement;

    class FakeElement {
      constructor(private readonly selectors: Set<string>) {}

      closest(selector: string): FakeElement | null {
        return this.selectors.has(selector) ? this : null;
      }
    }

    (globalThis as { HTMLElement?: unknown }).HTMLElement = FakeElement;

    try {
      const cancel = new FakeElement(new Set(['[data-slot="editable-cancel"]']));
      const trigger = new FakeElement(new Set(['[data-slot="editable-trigger"]']));
      const outside = new FakeElement(new Set());

      expect(isEditableActionElement(cancel as unknown as EventTarget)).toBe(true);
      expect(isEditableActionElement(trigger as unknown as EventTarget)).toBe(true);
      expect(isEditableActionElement(outside as unknown as EventTarget)).toBe(false);

      expect(shouldSubmitEditableOnBlur(cancel as unknown as EventTarget)).toBe(false);
      expect(shouldSubmitEditableOnBlur(trigger as unknown as EventTarget)).toBe(false);
      expect(shouldSubmitEditableOnBlur(outside as unknown as EventTarget)).toBe(true);
    } finally {
      (globalThis as { HTMLElement?: unknown }).HTMLElement = originalHTMLElement;
    }
  });
});
