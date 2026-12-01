import { persistTheme, resolveInitialTheme } from '@/app/providers/Theme/model/modules/theme-storage';

describe('theme-storage', () => {
  test('resolves initial theme from storage when stored value is light, dark, or system', () => {
    const storage = {
      getItem: jest.fn(),
    };

    storage.getItem.mockReturnValueOnce('dark');
    const darkTheme = resolveInitialTheme({
      defaultTheme: 'system',
      storage,
      storageKey: 'theme',
    });

    storage.getItem.mockReturnValueOnce('system');
    const systemTheme = resolveInitialTheme({
      defaultTheme: 'light',
      storage,
      storageKey: 'theme',
    });

    expect(darkTheme).toBe('dark');
    expect(systemTheme).toBe('system');
    expect(storage.getItem).toHaveBeenNthCalledWith(1, 'theme');
    expect(storage.getItem).toHaveBeenNthCalledWith(2, 'theme');
  });

  test('falls back to default theme when storage has no supported value', () => {
    const storage = {
      getItem: jest.fn().mockReturnValue('custom'),
    };

    const theme = resolveInitialTheme({
      defaultTheme: 'light',
      storage,
      storageKey: 'theme',
    });

    expect(theme).toBe('light');
  });

  test('persists explicit theme including system mode', () => {
    const storage = {
      setItem: jest.fn(),
    };

    persistTheme({
      storage,
      storageKey: 'theme',
      theme: 'dark',
    });

    persistTheme({
      storage,
      storageKey: 'theme',
      theme: 'system',
    });

    expect(storage.setItem).toHaveBeenCalledWith('theme', 'dark');
    expect(storage.setItem).toHaveBeenCalledWith('theme', 'system');
  });
});
