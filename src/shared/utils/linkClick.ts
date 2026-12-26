type Click = Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;

// Capture handlers and navigation bookkeeping also observe clicks handled by a child.
export function isPlainLeftClick(event: Click) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function isSameTabLinkClick(event: Click & { defaultPrevented: boolean }) {
  return !event.defaultPrevented && isPlainLeftClick(event);
}
