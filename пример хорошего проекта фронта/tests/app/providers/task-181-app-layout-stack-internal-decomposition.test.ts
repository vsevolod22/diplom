import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const themeRoot = path.resolve(repoRoot, 'src/app/providers/Theme');
const themeProviderPath = path.resolve(themeRoot, 'ThemeProvider.tsx');
const themeStoragePath = path.resolve(themeRoot, 'model/modules/theme-storage.ts');
const themeDomPath = path.resolve(themeRoot, 'model/modules/theme-dom.ts');

describe('TASK-181 app/layout stack internal decomposition', () => {
  test('delegates ThemeProvider state and side effects into model/modules', () => {
    const themeProviderSource = fs.readFileSync(themeProviderPath, 'utf8');

    expect(themeProviderSource).toContain("from './model/modules/theme-storage';");
    expect(themeProviderSource).toContain("from './model/modules/theme-dom';");
    expect(themeProviderSource).toContain('resolveInitialTheme({');
    expect(themeProviderSource).toContain('persistTheme({');
    expect(themeProviderSource).toContain('syncThemeWithDom({');

    expect(themeProviderSource).not.toContain('localStorage.getItem(storageKey)');
    expect(themeProviderSource).not.toContain('localStorage.setItem(storageKey, newTheme)');
    expect(themeProviderSource).not.toContain('localStorage.removeItem(storageKey)');
    expect(themeProviderSource).not.toContain("darkQuery.addEventListener('change', applySystemTheme)");
  });

  test('keeps reusable theme helpers centralized in model/modules', () => {
    const themeStorageSource = fs.readFileSync(themeStoragePath, 'utf8');
    const themeDomSource = fs.readFileSync(themeDomPath, 'utf8');

    expect(themeStorageSource).toContain('export const resolveInitialTheme');
    expect(themeStorageSource).toContain('export const persistTheme');
    expect(themeStorageSource).toContain("value === 'dark' || value === 'light'");

    expect(themeDomSource).toContain('export const syncThemeWithDom');
    expect(themeDomSource).toContain("darkQuery.addEventListener('change', applySystemTheme);");
    expect(themeDomSource).toContain("darkQuery.removeEventListener('change', applySystemTheme);");
  });
});
