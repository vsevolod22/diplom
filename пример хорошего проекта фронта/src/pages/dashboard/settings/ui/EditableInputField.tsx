import { Input, InputGroupAddon } from '@/shared/ui';
import { cn } from '@/shared/utils';
import type { UseFormRegisterReturn, UseFormResetField } from 'react-hook-form';
import type { UpdateUserFormValues } from '../model/form/settings-form';
import { FieldResetButton, FieldSaveButton } from './FieldActionButtons';

interface EditableInputFieldProps {
  type?: string;
  title: string;
  placeholder: string;
  error?: string;
  fieldName: keyof UpdateUserFormValues;
  registration: UseFormRegisterReturn;
  isDirty: boolean;
  isPending: boolean;
  disabled?: boolean;
  onSave: () => void | Promise<void>;
  onReset: UseFormResetField<UpdateUserFormValues>;
}

/**
 * Отрисовывает поле настроек пользователя с инлайн-кнопками сохранения и сброса.
 * Принимает controller поля и callbacks формы, возвращает JSX редактируемого input.
 */
export const EditableInputField = ({
  type = 'text',
  title,
  placeholder,
  error,
  fieldName,
  registration,
  isDirty,
  isPending,
  disabled = false,
  onSave,
  onReset,
}: EditableInputFieldProps) => {
  return (
    <Input
      type={type}
      title={title}
      placeholder={placeholder}
      error={error}
      disabled={disabled}
      keepGroupOpacityOnDisabled
      {...registration}
    >
      <InputGroupAddon align="inline-end" className={cn('gap-2 pr-4 invisible', isDirty && 'visible')}>
        <FieldSaveButton
          disabled={!isDirty || isPending || disabled}
          isPending={isPending}
          onClick={onSave}
        />
        <FieldResetButton disabled={isPending || disabled} onClick={() => onReset(fieldName)} />
      </InputGroupAddon>
    </Input>
  );
};
