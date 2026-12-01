import { useIsMobile } from '@/shared/hooks';
import { cn } from '@/shared/utils';
import type { ReactNode } from 'react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { BackButton } from './BackButton';

interface DashboardPageHeaderProps {
  title: React.ReactNode;
  onBack?: () => void;
  actions?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  className?: string;
  titleClassName?: string;
  subtitleClassName?: string;
}

/**
 * Отрисовывает заголовок dashboard-страницы с кнопкой назад, действиями и подзаголовком.
 * Принимает контент шапки и возвращает JSX контейнера заголовка.
 */
export const DashboardPageHeader = ({
  title,
  onBack,
  actions,
  subtitle,
  children,
  className,
  titleClassName,
  subtitleClassName,
}: DashboardPageHeaderProps) => {
  const isMobile = useIsMobile();
  const { t } = useTranslation('global');

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {!isMobile && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            {onBack && <BackButton onClick={onBack} label={t('common.back')} />}
            {actions && <div className="flex flex-col items-end gap-1">{actions}</div>}
          </div>
          <h1 className={cn('font-bold text-2xl', titleClassName)}>{title}</h1>
        </>
      )}
      {isMobile && (
        <>
          {onBack && <BackButton onClick={onBack} label={t('common.back')} />}
          <div className="flex flex-col gap-3 flex-row items-center justify-between gap-6">
            <h1 className={cn('font-bold text-2xl', titleClassName)}>{title}</h1>
            {actions && <div className="flex flex-col items-end gap-1">{actions}</div>}
          </div>
        </>
      )}
      {subtitle && (
        <div className={cn('text-base text-text-secondary leading-6', subtitleClassName)}>{subtitle}</div>
      )}
      {children}
    </div>
  );
};
