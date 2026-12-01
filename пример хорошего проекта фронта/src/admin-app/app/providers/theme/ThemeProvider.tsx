import { type ReactNode, useLayoutEffect, useState } from 'react';
import { syncThemeWithDom } from './model/theme-dom';
import { persistTheme, resolveInitialTheme } from './model/theme-storage';
import { type Theme, ThemeProviderContext, ThemeProviderState } from './model/theme-provider-context';

interface ThemeProviderProps {
  children: ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
}

/**
 * Хранит активную тему приложения, синхронизирует её с DOM и localStorage.
 * Принимает дочерние элементы и настройки темы по умолчанию, возвращает context provider темы.
 */
export function ThemeProvider({
  children,
  defaultTheme = 'system',
  storageKey = 'theme',
  ...props
}: ThemeProviderProps) {
  // Хранит текущую тему, вычисленную из storage и системных настроек.
  const [theme, setThemeState] = useState<Theme>(() =>
    resolveInitialTheme({
      defaultTheme,
      storage: localStorage,
      storageKey,
    }),
  );

  // Синхронизирует выбранную тему с DOM и системным media query.
  useLayoutEffect(() => {
    return syncThemeWithDom({
      createDarkModeMediaQuery: () => window.matchMedia('(prefers-color-scheme: dark)'),
      root: window.document.documentElement,
      theme,
    });
  }, [theme]);

  // Сохраняет новую тему в storage и обновляет состояние провайдера.
  const setTheme = (newTheme: Theme) => {
    persistTheme({
      storage: localStorage,
      storageKey,
      theme: newTheme,
    });

    setThemeState(newTheme);
  };

  const value: ThemeProviderState = { theme, setTheme };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}
