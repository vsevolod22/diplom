import * as React from 'react';

/**
 * Определяет, находится ли экран ниже указанной ширины (по умолчанию 768px).
 */
export function useIsMobile(maxWidth = 768) {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${maxWidth - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < maxWidth);
    };
    mql.addEventListener('change', onChange);
    setIsMobile(window.innerWidth < maxWidth);
    return () => mql.removeEventListener('change', onChange);
  }, [maxWidth]);

  return !!isMobile;
}
