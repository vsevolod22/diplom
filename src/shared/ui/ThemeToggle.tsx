import { Moon, Sun } from 'lucide-react';
import { toggleTheme, useTheme } from '@/shared/hooks/useTheme';

export function ThemeToggle() {
  const light = useTheme() === 'light';
  const Icon = light ? Moon : Sun;
  const label = light ? 'Включить тёмную тему' : 'Включить светлую тему';

  return (
    <button type="button" className="theme-toggle" aria-label={label} title={label} onClick={toggleTheme}>
      <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
    </button>
  );
}
