import { useEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';

export function useDiscoveryBoundary(
  open: boolean,
  close: () => void,
  pickerInput: ScanImageDiscoveryProps['pickerInput'],
) {
  const root = useRef<HTMLDivElement>(null);
  const pointerPress = useRef(false);

  useEffect(() => {
    if (!open || !root.current) {
      return;
    }

    const doc = root.current.ownerDocument;
    // On pointer focus changes, leave the inline list in place until the target
    // receives its click. Collapsing on blur moves the target between down and up.
    const start = (event: PointerEvent) => {
      pointerPress.current = event.isPrimary && event.button === 0;
    };
    const release = () => {
      pointerPress.current = false;
    };
    const finish = (event: Event) => {
      release();

      if (!root.current?.contains(event.target as Node)) {
        close();
      }
    };
    // Keep pointerPress through a touch tap's synthesized mouse events: releasing
    // on pointerup let the compatibility mousedown blur close the list and move
    // the target before click. Click capture releases it after the target is fixed.
    doc.addEventListener('pointerdown', start, true);
    // Capture before the click can remount the picker (for example, Back from tags).
    doc.addEventListener('click', finish, true);
    doc.addEventListener('pointercancel', finish);

    return () => {
      release();
      doc.removeEventListener('pointerdown', start, true);
      doc.removeEventListener('click', finish, true);
      doc.removeEventListener('pointercancel', finish);
    };
  }, [open, close]);

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (pointerPress.current || event.currentTarget.contains(event.relatedTarget)) {
      return;
    }

    if (!event.relatedTarget && event.target instanceof HTMLButtonElement && event.target.disabled) {
      return;
    }

    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape' || !open || event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    pickerInput.current?.focus({ preventScroll: true });
    close();
  }

  return { ref: root, onBlur, onKeyDown };
}
