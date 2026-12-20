import '@testing-library/jest-dom/vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  { name: 'the focused button was removed', ownsFocus: true, allowed: true, shouldRestore: true },
  { name: 'the user already left the button', ownsFocus: false, allowed: true, shouldRestore: false },
  { name: 'the screen no longer permits handoff', ownsFocus: true, allowed: false, shouldRestore: false },
])('restores focus only when expected: $name', ({ ownsFocus, allowed, shouldRestore }) => {
  const { result } = renderHook(useFocusAfterRemoval);
  const container = document.createElement('div');
  const button = document.createElement('button');
  const target = document.createElement('button');
  container.append(button, target);
  document.body.append(container);

  try {
    if (ownsFocus) {
      button.focus();
    }

    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValueOnce(true).mockReturnValue(false);
    const resolveTarget = vi.fn(() => target);
    const detach = result.current.trackRemoval(button, resolveTarget);
    detach?.();
    expect(resolveTarget).not.toHaveBeenCalled();
    expect(hasFocus).toHaveBeenCalledTimes(ownsFocus ? 1 : 0);
    button.remove();
    expect(document.body).toHaveFocus();

    result.current.restoreFocus(allowed);
    expect(shouldRestore ? target : document.body).toHaveFocus();
    result.current.restoreFocus(true);
    expect(resolveTarget).toHaveBeenCalledTimes(shouldRestore ? 1 : 0);
  } finally {
    container.remove();
  }
});
