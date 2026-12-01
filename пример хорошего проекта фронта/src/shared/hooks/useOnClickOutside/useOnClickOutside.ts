import { useEffect, useRef } from 'react';

/**
 * Хук для обработки клика вне элемента
 * @param handler - функция-обработчик, вызываемая при клике вне элемента
 * @param mouseEvent - тип события мыши (по умолчанию 'mousedown')
 *
 * @example
 * const ref = useOnClickOutside(() => {
 *   setIsMenuOpen(false);
 * });
 *
 * return <div ref={ref}>Menu content</div>;
 */
export const useOnClickOutside = <T extends HTMLElement = HTMLElement>(
  handler: (event: MouseEvent | TouchEvent) => void,
  mouseEvent: 'mousedown' | 'mouseup' = 'mousedown',
) => {
  const ref = useRef<T>(null);

  useEffect(() => {
    const listener = (event: MouseEvent | TouchEvent) => {
      const el = ref?.current;
      if (!el || el.contains((event?.target as Node) || null)) {
        return;
      }

      handler(event);
    };

    document.addEventListener(mouseEvent, listener);
    document.addEventListener('touchstart', listener);

    return () => {
      document.removeEventListener(mouseEvent, listener);
      document.removeEventListener('touchstart', listener);
    };
  }, [handler, mouseEvent]);

  return ref;
};
