import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Resolver, type UseFormReturn } from 'react-hook-form';
import { useMemo } from 'react';
import { ProjectIntegrationDefinition } from '../types/integration';
import {
  buildProjectIntegrationDefaultValues,
  createProjectIntegrationFormSchema,
  type ProjectIntegrationFormValues,
  type ProjectIntegrationSubmitValues,
} from './schema';

export type { ProjectIntegrationFormValues, ProjectIntegrationSubmitValues } from './schema';
export { buildProjectIntegrationFormValues } from './schema';

// Описывает RHF boundary формы одной строки интеграции.
export interface UseProjectIntegrationFormResult {
  defaultValues: ProjectIntegrationFormValues;
  form: UseFormReturn<ProjectIntegrationFormValues, unknown, ProjectIntegrationSubmitValues>;
}

// Создаёт RHF boundary для строки интеграции и не содержит orchestration-логики submit.
export const useProjectIntegrationForm = (
  definition: Pick<ProjectIntegrationDefinition, 'id' | 'fields' | 'initialValues'>,
): UseProjectIntegrationFormResult => {
  const defaultValues = useMemo(
    () => buildProjectIntegrationDefaultValues(definition.fields, definition.initialValues),
    [definition.fields, definition.initialValues],
  );
  const schema = useMemo(() => createProjectIntegrationFormSchema(definition), [definition]);

  const form = useForm<ProjectIntegrationFormValues, unknown, ProjectIntegrationSubmitValues>({
    resolver: zodResolver(schema) as Resolver<
      ProjectIntegrationFormValues,
      unknown,
      ProjectIntegrationSubmitValues
    >,
    defaultValues,
    mode: 'onBlur',
    reValidateMode: 'onBlur',
  });

  return {
    defaultValues,
    form,
  };
};
