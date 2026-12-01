import { Theme } from './theme-provider-context';

type ThemeStorageReader = Pick<Storage, 'getItem'>;
type ThemeStorageWriter = Pick<Storage, 'removeItem' | 'setItem'>;

interface ResolveInitialThemeInput {
  defaultTheme: Theme;
  storage: ThemeStorageReader;
  storageKey: string;
}

interface PersistThemeInput {
  storage: ThemeStorageWriter;
  storageKey: string;
  theme: Theme;
}

const isStoredTheme = (value: string | null): value is Theme =>
  value === 'dark' || value === 'light' || value === 'system';

export const resolveInitialTheme = ({
  defaultTheme,
  storage,
  storageKey,
}: ResolveInitialThemeInput): Theme => {
  const storedTheme = storage.getItem(storageKey);
  return isStoredTheme(storedTheme) ? storedTheme : defaultTheme;
};

export const persistTheme = ({ storage, storageKey, theme }: PersistThemeInput): void => {
  storage.setItem(storageKey, theme);
};
