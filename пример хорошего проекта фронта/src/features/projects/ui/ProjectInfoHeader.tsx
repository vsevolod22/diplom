import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';

interface ProjectInfoHeaderProps {
  title?: string;
  description?: string;
  className?: string;
  titleClassName?: string;
  descriptionClassName?: string;
}

/**
 * Показывает заголовок и описание секции формы проекта.
 * @param title Позволяет переопределить локализованный заголовок, а `description*` и `className*` управляют текстом и классами. Возвращает JSX шапки секции.
 */
export const ProjectInfoHeader = ({
  title,
  description,
  className,
  titleClassName,
  descriptionClassName,
}: ProjectInfoHeaderProps) => {
  const { t } = useTranslation('project');
  const resolvedTitle = title ?? t('form.info_title');
  const resolvedDescription = description ?? '';

  return (
    <div className={cn('flex w-full flex-col gap-3', className)}>
      {resolvedTitle ? (
        <h2
          className={cn('font-inter text-3xl font-semibold leading-9 text-text-quaternary', titleClassName)}
        >
          {resolvedTitle}
        </h2>
      ) : null}
      {resolvedDescription ? (
        <p
          className={cn(
            'sm:text-xs w-full font-inter text-xs font-medium leading-4 text-text-secondary',
            descriptionClassName,
          )}
        >
          {resolvedDescription}
        </p>
      ) : null}
    </div>
  );
};
