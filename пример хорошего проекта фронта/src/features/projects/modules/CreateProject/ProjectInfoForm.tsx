import { Input, Textarea } from '@/shared/ui';
import type { ProjectInfoFormValues } from '../../model/form/project-info-form.control';
import { useProjectInfoForm } from '../../model/hooks/useProjectForms';
import { ProjectFormContainer } from '../../ui/ProjectFormContainer';
import { ProjectFormField } from '../../ui/ProjectFormField';
import { ProjectFormFooter } from '../../ui/ProjectFormFooter';
import { ProjectInfoHeader } from '../../ui/ProjectInfoHeader';
import { useTranslation } from 'react-i18next';

interface ProjectInfoFormProps {
  onBack?: () => void;
  onNext?: (data: ProjectInfoFormValues) => void;
  isDialog?: boolean;
  initialValues?: ProjectInfoFormValues | null;
}

/**
 * Рендерит шаг ввода названия и описания проекта для страницы или диалога создания.
 * @param onBack Колбэк возврата к предыдущему шагу.
 * @param onNext Колбэк перехода дальше с валидными данными формы.
 * @returns JSX формы базовой информации проекта.
 */
export const ProjectInfoForm = ({ onBack, onNext, isDialog = false, initialValues }: ProjectInfoFormProps) => {
  const { register, handleSubmit, errors } = useProjectInfoForm(initialValues);
  const { t } = useTranslation(['project', 'global']);

  // Передаёт валидные значения формы родителю текущего сценария.
  const handleFormSubmit: (data: ProjectInfoFormValues) => void = (data) => {
    onNext?.(data);
  };

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="h-full">
      <ProjectFormContainer isDialog={isDialog}>
        <div className="flex w-full flex-col gap-6 ">
          <ProjectInfoHeader title={t('form.create_title')} description={t('form.create_description')} />
          <div className="flex flex-col items-start justify-start gap-5 self-stretch">
            {/* Input - Название проекта */}
            <ProjectFormField label={t('form.fields.name')} error={errors.name?.message}>
              <Input {...register('name')} placeholder={t('form.placeholders.name')} />
            </ProjectFormField>

            {/* Textarea - Краткое описание */}
            <ProjectFormField label={t('form.fields.description')} error={errors.description?.message}>
              <Textarea
                {...register('description')}
                placeholder={t('form.placeholders.description_hint')}
                className="min-h-[120px]"
              />
            </ProjectFormField>
          </div>
        </div>

        {/* Кнопки действий */}
        <ProjectFormFooter
          isDialog={isDialog}
          onBack={onBack}
          onNext={() => {}}
          nextLabel={t('global:common.next')}
          submitButton
        />
      </ProjectFormContainer>
    </form>
  );
};
