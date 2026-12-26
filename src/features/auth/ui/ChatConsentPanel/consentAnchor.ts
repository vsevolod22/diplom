import type { RefObject } from 'react';
import type { Location } from 'react-router-dom';

export const consentAnchorId = 'account-chat-consent';
// The private panel can remount during session revalidation without a new route visit.
const handledConsentAnchors = new WeakSet<Location>();

function watchInteraction(location: Location, canTakeFocus: (element: EventTarget | null) => boolean) {
  // Remember interaction even if the selected control loses focus before the GET settles.
  const guard = new AbortController();
  const cancel = () => {
    handledConsentAnchors.add(location);
    guard.abort();
  };
  const options = { capture: true, signal: guard.signal };
  document.addEventListener(
    'focusin',
    (event) => {
      if (!canTakeFocus(event.target)) {
        cancel();
      }
    },
    options,
  );
  document.addEventListener('pointerdown', cancel, options);
  document.addEventListener('keydown', cancel, options);
  window.addEventListener('blur', cancel, { signal: guard.signal });

  return () => guard.abort();
}

export function handleConsentAnchor(
  location: Location,
  settled: boolean,
  heading: RefObject<HTMLHeadingElement | null>,
) {
  if (
    location.pathname !== '/account' ||
    location.hash !== `#${consentAnchorId}` ||
    handledConsentAnchors.has(location)
  ) {
    return;
  }

  // SiteLayout can focus its route container automatically while the panel is still loading.
  const routeContent = document.getElementById('site-content');
  const canTakeFocus = (element: EventTarget | null) =>
    element === document.body ||
    element === document.documentElement ||
    (routeContent !== null && element === routeContent);

  if (!canTakeFocus(document.activeElement)) {
    handledConsentAnchors.add(location);

    return;
  }

  if (!settled) {
    return watchInteraction(location, canTakeFocus);
  }

  handledConsentAnchors.add(location);
  const target = heading.current;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}
