export function focusScanCreateStep(target: HTMLElement | null, block: ScrollLogicalPosition = 'nearest') {
  if (!target) {
    return;
  }

  target.focus({ preventScroll: true });
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView?.({ block, behavior: reducedMotion ? 'instant' : 'smooth' });
}
