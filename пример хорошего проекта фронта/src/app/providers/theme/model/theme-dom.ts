import { Theme } from "./theme-provider-context";

type ThemeRoot = Pick<HTMLElement, 'classList'>;
type DarkModeMediaQuery = Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>;

interface SyncThemeWithDomInput {
  createDarkModeMediaQuery: () => DarkModeMediaQuery;
  root: ThemeRoot;
  theme: Theme;
}

const applyDarkClass = (root: ThemeRoot, isDark: boolean): void => {
  root.classList.toggle('dark', isDark);
};

export const syncThemeWithDom = ({
  createDarkModeMediaQuery,
  root,
  theme,
}: SyncThemeWithDomInput): (() => void) | void => {
  if (theme !== 'system') {
    applyDarkClass(root, theme === 'dark');
    return;
  }

  const darkQuery = createDarkModeMediaQuery();
  const applySystemTheme = () => {
    applyDarkClass(root, darkQuery.matches);
  };

  applySystemTheme();
  darkQuery.addEventListener('change', applySystemTheme);

  return () => {
    darkQuery.removeEventListener('change', applySystemTheme);
  };
};
