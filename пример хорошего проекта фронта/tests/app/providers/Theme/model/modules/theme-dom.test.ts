import { syncThemeWithDom } from '@/app/providers/Theme/model/modules/theme-dom';

type ThemeRoot = Parameters<typeof syncThemeWithDom>[0]['root'];
type DarkModeMediaQuery = ReturnType<Parameters<typeof syncThemeWithDom>[0]['createDarkModeMediaQuery']>;

const createRoot = (toggle: jest.Mock): ThemeRoot =>
  ({
    classList: {
      toggle,
    },
  }) as unknown as ThemeRoot;

const createDarkModeMediaQuery = (
  matches: boolean,
  addEventListener: jest.Mock,
  removeEventListener: jest.Mock,
): DarkModeMediaQuery =>
  ({
    addEventListener,
    matches,
    removeEventListener,
  }) as unknown as DarkModeMediaQuery;

describe('theme-dom', () => {
  test('applies explicit dark or light class without media query subscription', () => {
    const darkToggle = jest.fn();
    const lightToggle = jest.fn();
    const createMediaQuery = jest.fn();

    const darkCleanup = syncThemeWithDom({
      createDarkModeMediaQuery: createMediaQuery,
      root: createRoot(darkToggle),
      theme: 'dark',
    });

    const lightCleanup = syncThemeWithDom({
      createDarkModeMediaQuery: createMediaQuery,
      root: createRoot(lightToggle),
      theme: 'light',
    });

    expect(darkToggle).toHaveBeenCalledWith('dark', true);
    expect(lightToggle).toHaveBeenCalledWith('dark', false);
    expect(createMediaQuery).not.toHaveBeenCalled();
    expect(darkCleanup).toBeUndefined();
    expect(lightCleanup).toBeUndefined();
  });

  test('binds and unbinds system theme listener', () => {
    const toggle = jest.fn();
    const addEventListener = jest.fn();
    const removeEventListener = jest.fn();
    const mediaQuery = createDarkModeMediaQuery(true, addEventListener, removeEventListener);
    const createMediaQuery = jest.fn().mockReturnValue(mediaQuery);

    const cleanup = syncThemeWithDom({
      createDarkModeMediaQuery: createMediaQuery,
      root: createRoot(toggle),
      theme: 'system',
    });

    expect(createMediaQuery).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveBeenCalledWith('dark', true);
    expect(addEventListener).toHaveBeenCalledTimes(1);

    const listener = addEventListener.mock.calls[0]?.[1] as (() => void) | undefined;
    expect(listener).toBeDefined();

    (mediaQuery as { matches: boolean }).matches = false;
    listener?.();

    expect(toggle).toHaveBeenLastCalledWith('dark', false);

    cleanup?.();
    expect(removeEventListener).toHaveBeenCalledWith('change', listener);
  });
});
