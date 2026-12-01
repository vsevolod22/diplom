import { useWatch, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { PasswordValidator } from './PasswordValidator';

interface PasswordValidatorWatcherProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  isVisible: boolean;
}

/**
 * Изолирует подписку на поле пароля, чтобы ввод не ререндерил всю форму.
 */
export const PasswordValidatorWatcher = <TFieldValues extends FieldValues>({
  control,
  name,
  isVisible,
}: PasswordValidatorWatcherProps<TFieldValues>) => {
  const passwordValue = useWatch({ control, name });

  if (!isVisible || typeof passwordValue !== 'string' || passwordValue.length === 0) {
    return null;
  }

  return <PasswordValidator password={passwordValue} />;
};
