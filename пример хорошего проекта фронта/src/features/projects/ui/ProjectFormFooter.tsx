import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';

interface ProjectFormFooterProps {
  isDialog?: boolean;
  onBack?: () => void;
  onNext?: () => void;
  backLabel?: string;
  nextLabel?: string;
  disabled?: boolean;
  submitButton?: boolean;
  className?: string;
}

/**
 * Вариативный футер формы проекта
 * isDialog=false: десктопная версия с абсолютным позиционированием
 * isDialog=true: мобильная версия с кнопками в ряд
 */
export const ProjectFormFooter = ({
  isDialog = false,
  onBack,
  onNext,
  backLabel,
  nextLabel,
  className = '',
  disabled = false,
  submitButton = false,
}: ProjectFormFooterProps) => {
  const { t } = useTranslation(['project', 'global']);
  const resolvedBackLabel = backLabel ?? t('global:common.back');
  const resolvedNextLabel = nextLabel ?? t('global:common.next');

  if (isDialog) {
    // Мобильная версия - кнопки в ряд
    return (
      <div className={cn(className, 'inline-flex items-start justify-end gap-3')}>
        {onBack && (
          <Button
            type="button"
            onClick={onBack}
            variant="outline"
            className="overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5"
            disabled={disabled}
          >
            <span className="font-bold font-inter text-sm text-text-tertiary">{resolvedBackLabel}</span>
          </Button>
        )}
        {onNext && (
          <Button
            type={submitButton ? 'submit' : 'button'}
            onClick={submitButton ? undefined : onNext}
            className="overflow-hidden rounded-lg bg-primary px-5 py-2.5"
            disabled={disabled}
          >
            <span className="font-inter font-semibold text-on-primary text-sm">{resolvedNextLabel}</span>
          </Button>
        )}
      </div>
    );
  }

  // Десктопная версия - футер с тенью внизу карточки
  return (
    <div className="absolute top-[525px] left-0 w-[695px] overflow-hidden rounded-br-[32px] rounded-bl-[32px] border-fill-quaternary border-r border-b border-l bg-fill-primary px-8 pt-4 pb-8 shadow-[0px_4px_4px_0px_rgba(0,0,0,0.25)]">
      <div className="inline-flex items-center justify-end self-stretch gap-3">
        {onBack && (
          <Button
            type="button"
            onClick={onBack}
            variant="outline"
            className="overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5"
            disabled={disabled}
          >
            <span className="font-bold font-inter text-sm text-text-tertiary">{resolvedBackLabel}</span>
          </Button>
        )}
        {onNext && (
          <Button
            type={submitButton ? 'submit' : 'button'}
            onClick={submitButton ? undefined : onNext}
            className="overflow-hidden rounded-lg bg-primary px-5 py-2.5"
            disabled={disabled}
          >
            <span className="font-inter font-semibold text-on-primary text-sm">{resolvedNextLabel}</span>
          </Button>
        )}
      </div>
    </div>
  );
};
