import { Eye, EyeClosed } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Input } from '@/shared/ui';

interface PasswordInputProps extends ComponentProps<'input'> {
  className?: string;
}
/**
 * Отображает поле пароля с кнопкой переключения видимости значения.
 * @param className Дополнительные классы инпута.
 * @param props Нативные props поля ввода кроме `type`.
 * @returns Поле ввода пароля с toggle-кнопкой.
 */
export function PasswordInput({ className, ref, ...props }: PasswordInputProps) {
  // Хранит режим отображения значения пароля.
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative flex w-full items-center">
      <Input ref={ref} type={showPassword ? 'text' : 'password'} className={className} {...props} />
      {/* Переключает видимость введенного пароля. */}
      <button
        type="button"
        onClick={() => setShowPassword(!showPassword)}
        className="absolute right-3 flex h-6 w-6 cursor-pointer items-center justify-center text-text-secondary transition-colors hover:text-text-tertiary"
      >
        {showPassword ? <Eye className="h-5 w-5" strokeWidth={1.5} /> : <EyeClosed className="h-5 w-5" strokeWidth={1.5} />}
      </button>
    </div>
  );
}
