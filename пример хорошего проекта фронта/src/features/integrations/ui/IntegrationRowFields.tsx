import { FormError, Input, Textarea } from '@/shared/ui';
import { cn } from '@/shared/utils';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';

import type { ProjectIntegrationFormValues } from '@/features/integrations/model/form/project-integrations-form.control';
import type { ProjectIntegrationFieldDefinition } from '@/features/integrations/model/types/integration';

export interface IntegrationRowFieldsProps {
  definitionId: string;
  fields: ProjectIntegrationFieldDefinition[];
  errors: FieldErrors<ProjectIntegrationFormValues>;
  register: UseFormRegister<ProjectIntegrationFormValues>;
  isEditing: boolean;
  readOnly: boolean;
}

export const IntegrationRowFields = ({
  definitionId,
  fields,
  errors,
  register,
  isEditing,
  readOnly,
}: IntegrationRowFieldsProps) => {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {fields.map((field) => {
        const fieldId = `${definitionId}-${field.name}`;
        const fieldError = errors[field.name];
        const errorMessage = typeof fieldError?.message === 'string' ? fieldError.message : undefined;
        const isTextarea = field.type === 'textarea';
        const commonFieldProps = {
          id: fieldId,
          'aria-label': field.label,
          placeholder: field.placeholder,
          disabled: !isEditing || readOnly,
          autoComplete: 'off',
          spellCheck: false,
          autoCapitalize: 'off' as const,
          autoCorrect: 'off',
          'data-lpignore': 'true',
          'data-1p-ignore': 'true',
        };

        return (
          <div key={field.name} className={cn('flex flex-col gap-2', field.fullWidth && 'md:col-span-2')}>
            {isTextarea ? (
              <>
                <Textarea
                  rows={field.rows ?? 4}
                  {...commonFieldProps}
                  {...register(field.name)}
                />
                <FormError message={errorMessage} />
              </>
            ) : (
              <Input
                type={field.type ?? 'text'}
                error={errorMessage}
                inputMode="text"
                {...commonFieldProps}
                {...register(field.name)}
              />
            )}
            {field.helperText ? <p className="text-text-secondary text-xs">{field.helperText}</p> : null}
          </div>
        );
      })}
    </div>
  );
};
