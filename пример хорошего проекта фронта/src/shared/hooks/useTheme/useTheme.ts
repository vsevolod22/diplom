import { ThemeProviderContext } from '@/app/providers/theme/model/theme-provider-context';
import { useContext } from 'react';

/**
 * Возвращает значение theme context с текущей темой и методом её переключения.
 * Вызывает ошибку вне `ThemeProvider` и возвращает состояние темы провайдера.
 */
export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }

  return context;
};
 
