import { PasswordValidatorProgress } from './PasswordValidatorProgress';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';
import { getPasswordValidation } from '../../model/utils/get-password-validation';

interface PasswordValidatorProps{
  className?: string,
  password: string;
}

export const PasswordValidator = ({ password, className }: PasswordValidatorProps) => {
  const { t } = useTranslation('auth');
  const { validatedRules, progress } = getPasswordValidation(password);

  return (
    <div className="absolute bottom-[calc(100%+8px)] left-0">
      <div
        className={cn(
          'relative w-[min(18rem,calc(100vw-2.5rem))] rounded-xl border border-border bg-background p-3.5 pb-1',
          className,
        )}
      >
        <div className="-bottom-2 absolute left-4 h-2 w-4 overflow-hidden">
          <div className="-top-2 relative h-3 w-3 rotate-45 border border-border bg-fill-primary" />
        </div>

        <p className="font-medium text-base-content-100 text-xs sm:text-sm">
          {t('password_validator.strength', { progress })}
        </p>
        <PasswordValidatorProgress className="my-2" value={progress} />
        <p className="font-medium text-base-content-100 text-xs sm:text-sm">
          {t('password_validator.requirements_title')}
        </p>
        <div className="mt-2 flex flex-col gap-0.5 text-text-secondary">
          {validatedRules.map((rule) => (
            <p
              key={rule.id}
              className={cn('flex items-center gap-1 font-medium text-gray-4 text-xs sm:text-sm', {
                'text-primary': rule.isValid,
              })}
            >
              {rule.isValid && (
                <svg
                  className={cn('text-gray-4', {
                    'text-primary': rule.isValid,
                  })}
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <title>Checkmark</title>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              )}
              {t(rule.label)}
            </p>
          ))}
        </div>
        <p className="mt-2 font-medium text-base-content-100 text-xs sm:text-sm">
          {t('password_validator.warning')}
        </p>
      </div>
    </div>
  );
};
