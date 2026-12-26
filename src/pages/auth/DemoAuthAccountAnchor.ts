import { useCallback, useLayoutEffect, useRef } from 'react';

type AccountAnchorOptions = {
  account: boolean;
  hash: string;
  confirmedOwner: string | null;
  preferencesOpen: boolean;
  setPreferencesSection: (section: { owner: string; open: boolean }) => void;
};

export function useAccountAnchor({
  account,
  hash,
  confirmedOwner,
  preferencesOpen,
  setPreferencesSection,
}: AccountAnchorOptions) {
  const accountAnchorHandled = useRef(false);
  const preferenceAnchor = hash === '#report-preferences-summary' || hash === '#report-preferences-language';
  const focusAccountAnchor = useCallback(() => {
    if (accountAnchorHandled.current) {
      return;
    }

    const active = document.activeElement;

    if (active && active !== document.body && active.id !== 'site-content') {
      return;
    }

    const id = preferenceAnchor ? hash.slice(1) : 'account-ai-limits-title';
    const target = document.getElementById(id);

    if (!target || target.matches(':disabled')) {
      return;
    }

    accountAnchorHandled.current = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [hash, preferenceAnchor]);
  useLayoutEffect(() => {
    if (!confirmedOwner || accountAnchorHandled.current) {
      return;
    }

    if (preferenceAnchor && !preferencesOpen) {
      setPreferencesSection({ owner: confirmedOwner, open: true });
    }

    if (hash === '#account-ai-limits') {
      focusAccountAnchor();
    }
  }, [confirmedOwner, focusAccountAnchor, hash, preferenceAnchor, preferencesOpen, setPreferencesSection]);
  useLayoutEffect(() => {
    if (!account || !preferenceAnchor || accountAnchorHandled.current) {
      return;
    }

    // The panel may become ready after the user has already moved focus.
    const cancel = () => {
      accountAnchorHandled.current = true;
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== document.getElementById('site-content')) {
        cancel();
      }
    };
    const guard = new AbortController();
    const options = { capture: true, signal: guard.signal };
    document.addEventListener('focusin', onFocus, options);
    document.addEventListener('pointerdown', cancel, options);
    document.addEventListener('keydown', cancel, options);
    window.addEventListener('blur', cancel, { signal: guard.signal });

    return () => guard.abort();
  }, [account, preferenceAnchor]);

  return preferenceAnchor ? focusAccountAnchor : undefined;
}
