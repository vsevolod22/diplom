import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Reset only after the destination mounts. Back/Forward retain the browser's saved position.
export function useHomeEntryScroll() {
  const { key, hash, state } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (navigation === 'PUSH' && state?.fromHome === true && !hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [key, hash, navigation, state]);
}
