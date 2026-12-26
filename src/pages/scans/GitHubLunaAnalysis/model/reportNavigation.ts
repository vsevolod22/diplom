import type { MouseEvent } from 'react';
import { isSameTabLinkClick } from '@/shared/utils/linkClick';

export function shouldIgnoreClick(event: MouseEvent) {
  return !isSameTabLinkClick(event);
}

export function focusFragment(event: MouseEvent<HTMLAnchorElement>) {
  if (shouldIgnoreClick(event)) {
    return;
  }

  const target = event.currentTarget.ownerDocument.getElementById(event.currentTarget.hash.slice(1));
  focusSection(target);
}

export function focusSection(target: HTMLElement | null) {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}
