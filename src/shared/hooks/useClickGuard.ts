import { useCallback, useRef, type MouseEvent } from 'react';

type Activation = {
  control: Element;
  key: string | null;
  time: number;
  x: number;
  y: number;
};

/** Ignore the second click when the first one replaced the action under the pointer. */
export function useClickGuard() {
  const previous = useRef<Activation | null>(null);

  return useCallback((event: MouseEvent<HTMLElement>) => {
    const control =
      event.target instanceof Element
        ? event.target.closest('button, a[href], [role="button"], [data-click-key]')
        : null;

    if (
      !control ||
      !event.detail ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (!event.clientX && !event.clientY && event.detail === 1)
    ) {
      previous.current = null;

      return;
    }

    const key = control.getAttribute('data-click-key');
    const last = previous.current;
    const { clientX: x, clientY: y, timeStamp: time } = event;

    if (
      last &&
      (last.control !== control || last.key !== key) &&
      time >= last.time &&
      time - last.time <= 500 &&
      Math.abs(x - last.x) <= 4 &&
      Math.abs(y - last.y) <= 4
    ) {
      event.preventDefault();
      event.stopPropagation();

      return;
    }

    previous.current = { control, key, time, x, y };
  }, []);
}
