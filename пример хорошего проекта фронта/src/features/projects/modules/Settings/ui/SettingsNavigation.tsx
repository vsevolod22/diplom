import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';

interface SettingsNavigationItem {
  id: string;
  label: string;
  onClick: () => void;
}

interface SettingsNavigationProps {
  items: SettingsNavigationItem[];
  activeId: string;
  onDeleteClick?: () => void;
  deleteLabel?: string;
  variant?: 'sidebar' | 'tabs';
}

/**
 * Навигация настроек проекта: sidebar на desktop и tabs на mobile.
 */
export const SettingsNavigation = ({
  items,
  activeId,
  onDeleteClick,
  deleteLabel,
  variant = 'sidebar',
}: SettingsNavigationProps) => {
  const { t } = useTranslation('project');
  const resolvedDeleteLabel = deleteLabel ?? t('settings.delete_project');

  if (variant === 'sidebar') {
    return (
      <div className="hidden h-full shrink-0 flex-col items-start py-3 md:flex md:w-48">
        <div className="flex flex-col gap-4 px-0">
          {items.map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              onClick={item.onClick}
              className={cn(
                'justify-start w-fit px-4 font-inter font-medium text-sm leading-5 transition-colors md:text-base md:leading-6',
                activeId === item.id ? 'text-foreground' : 'text-text-secondary hover:text-text-tertiary',
              )}
            >
              {item.label}
            </Button>
          ))}

          {onDeleteClick ? (
            <Button
              type="button"
              variant="ghost"
              onClick={onDeleteClick}
              className="justify-start px-4 font-inter font-medium text-danger text-sm leading-5 transition-colors hover:text-danger-hover md:text-base md:leading-6"
            >
              {resolvedDeleteLabel}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-between gap-3 border-fill-quaternary border-b p-4 md:hidden">
      <div className="flex flex-wrap gap-4">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className={cn(
              'pb-2 font-inter font-medium text-sm leading-5 transition-colors whitespace-nowrap',
              activeId === item.id ? 'border-primary border-b-2 text-on-primary' : 'text-text-secondary',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {onDeleteClick ? (
        <button
          type="button"
          onClick={onDeleteClick}
          className="self-start mt-[0.0625rem] md:pb-1 font-inter font-medium text-danger text-sm leading-5 transition-colors hover:text-danger-hover"
        >
          {resolvedDeleteLabel}
        </button>
      ) : null}
    </div>
  );
};
