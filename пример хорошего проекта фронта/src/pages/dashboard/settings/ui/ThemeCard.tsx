import type { Theme } from '@/app/providers/theme/model/theme-provider-context';
import DarkThemePreview from '@/assets/Settings/DarkTheme.svg?react';
import LightThemePreview from '@/assets/Settings/LightTheme.svg?react';
import SystemThemePreview from '@/assets/Settings/SystemTheme.svg?react';
import { RadioGroupItem } from '@/shared/ui';
import { cn } from '@/shared/utils';

interface ThemeCardProps {
  theme: Theme;
  label: string;
  isSelected: boolean;
  onSelect?: () => void;
}

/**
 * Показывает один вариант темы интерфейса в мобильном и desktop-представлениях.
 * Принимает тему, подпись и callback выбора, возвращает JSX карточки темы.
 */
export const ThemeCard = ({ theme, label, isSelected, onSelect }: ThemeCardProps) => {
  return (
    <>
      <label className="flex cursor-pointer items-center gap-3 sm:hidden" onClick={onSelect}>
        <RadioGroupItem value={theme} checked={isSelected} />
        <span className="font-medium text-sm text-text-tertiary leading-tight">{label}</span>
      </label>

      <label
        onClick={onSelect}
        className={cn(
          'relative hidden h-38 w-46 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-fill-quaternary sm:block',
          'lg:h-45 lg:w-48 lg:rounded-lg',
          'border-2 lg:border-2',
          isSelected ? 'border-primary' : 'border-fill-quaternary',
        )}
      >
        <div className="absolute inset-x-0 top-3 flex justify-center lg:top-3.5">
          {theme === 'dark' && <DarkThemePreview className="h-22 lg:h-25.5" />}
          {theme === 'light' && <LightThemePreview className="h-22 lg:h-25.5" />}
          {theme === 'system' && <SystemThemePreview className="h-22 lg:h-25.5" />}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex h-9 items-center rounded-b-lg bg-fill-secondary px-2.5 lg:h-12 lg:px-3.25">
          <div className="flex items-center gap-1.5 md:gap-3">
            <RadioGroupItem value={theme} checked={isSelected} className="pointer-events-none" />
            <span className="font-medium text-text-tertiary text-xs lg:text-base">{label}</span>
          </div>
        </div>
      </label>
    </>
  );
};
