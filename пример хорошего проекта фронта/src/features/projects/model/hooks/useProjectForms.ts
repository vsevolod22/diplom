import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import {
  defaultProjectInfoValues,
  projectInfoFormResolver,
  type ProjectInfoFormValues,
} from '../form/project-info-form.control';

/**
 * Возвращает API react-hook-form для шага базовой информации проекта.
 * @returns Регистрацию полей, submit-обработчик, watch, ошибки и сброс формы.
 */
export const useProjectInfoForm = (initialValues?: ProjectInfoFormValues | null) => {
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<ProjectInfoFormValues>({
    mode: 'onChange',
    defaultValues: initialValues ?? defaultProjectInfoValues,
    resolver: projectInfoFormResolver,
  });

  useEffect(() => {
    reset(initialValues ?? defaultProjectInfoValues);
  }, [initialValues, reset]);

  return {
    register,
    handleSubmit,
    watch,
    errors,
    reset,
  };
};
