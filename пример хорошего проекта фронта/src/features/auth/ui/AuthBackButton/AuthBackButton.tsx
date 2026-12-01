import ArrowLeft from '@/shared/assets/Auth/arrowLeft.svg?react';
import { cn } from '@/shared/utils';
import { ChevronLeft } from 'lucide-react';

interface AuthBackButtonProps {
  onClick: () => void;
  label?: string;
  className?: string;
}

/**
 * Отображает кнопку возврата в auth-сценариях с иконкой и опциональной подписью.
 * @param onClick Коллбек возврата на предыдущий шаг.
 * @param label Необязательная подпись рядом с иконкой.
 * @param className Дополнительные классы кнопки.
 * @returns Кнопку возврата для auth-экранов.
 */
export const AuthBackButton = ({ onClick, label, className }: AuthBackButtonProps) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'cursor-pointer transition-opacity hover:opacity-80',
        label ? 'inline-flex w-fit items-center gap-2' : 'relative size-6 overflow-hidden',
        className,
      )}
    >
      <ArrowLeft
        className={cn(
          'hidden fill-foreground text-text-tertiary sm:block',
          label ? 'size-5' : 'absolute top-[4.50px] left-[3px] h-3.5 w-4',
        )}
        strokeWidth={2}
      />
      <ChevronLeft
        className={cn(
          'hidden text-foreground max-sm:block',
          label ? 'size-6' : 'absolute top-[4.50px] left-[3px] h-3.5 w-4',
        )}
        strokeWidth={2}
      />
      {label && <span className="font-bold text-base text-text-tertiary leading-6">{label}</span>}
    </button>
  );
};
