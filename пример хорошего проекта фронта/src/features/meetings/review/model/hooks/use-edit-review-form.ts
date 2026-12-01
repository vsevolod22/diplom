import { useFieldArray, useForm } from 'react-hook-form';

import {
  editReviewFormResolver,
  mapResponseToFormValues,
  type EditReviewFormValues,
} from '../form/edit-review-form.control';
import type { MeetingSummaryResponse } from '@/features/meetings/core';

/**
 * Инициализирует форму редактирования обзора и массив ToDo.
 * Принимает начальный summary только для первого наполнения `defaultValues`.
 * Возвращает форму, поля ToDo и операции добавления/удаления.
 */
export const useEditReviewForm = (summary?: MeetingSummaryResponse | null) => {
  const form = useForm<EditReviewFormValues>({
    mode: 'onBlur',
    defaultValues: mapResponseToFormValues(summary ?? null),
    resolver: editReviewFormResolver,
    shouldUnregister: false,
  });

  // Управляет массивом to_do через react-hook-form.
  const todoArray = useFieldArray({
    control: form.control,
    name: 'to_do',
    shouldUnregister: false,
  });

  return {
    form,
    todoFields: todoArray.fields,
    appendTodo: todoArray.append,
    removeTodo: todoArray.remove,
  };
};
