import { useState } from 'react';

export function useHistoryContinuation(hasNextPage: boolean, nextPage: () => void) {
  const [requested, setRequested] = useState(false);

  function requestNextPage() {
    setRequested(true);
    nextPage();
  }

  return { showContinuation: hasNextPage || requested, requestNextPage };
}
