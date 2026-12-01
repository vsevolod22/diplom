import type { ReactNode } from 'react';

import { AuthBackButton } from '../AuthBackButton/AuthBackButton';

interface AuthStepHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  onBack: () => void;
  backLabel?: string;
  className?: string;
}

/**
 * Отрисовывает заголовок шага auth-сценария с кнопкой возврата и описанием.
 * @param title Основной заголовок шага.
 * @param description Дополнительный поясняющий текст.
 * @param onBack Обработчик возврата.
 * @param backLabel Необязательная подпись рядом с кнопкой назад.
 * @param className Дополнительные классы для контейнера.
 * @returns Унифицированный заголовок шага auth-формы.
 */
export const AuthStepHeader = ({ title, description, onBack, backLabel, className }: AuthStepHeaderProps) => {
  return (
    <div className={className ?? 'flex w-full flex-col items-start gap-3'}>
      <AuthBackButton onClick={onBack} label={backLabel} />
      <div className="font-inter font-semibold text-2xl text-text-quaternary leading-8 sm:text-3xl sm:leading-loose">
        {title}
      </div>
      {description ? (
        <div className="text-balance font-inter text-sm font-medium text-text-primary leading-tight sm:text-base sm:leading-normal">
          {description}
        </div>
      ) : null}
    </div>
  );
};
