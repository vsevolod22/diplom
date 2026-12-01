import { ProjectFormField } from '../../ui/ProjectFormField';
import { ProjectInfoHeader } from '../../ui/ProjectInfoHeader';
import { ProjectStatusRadioGroup } from '../../ui/ProjectStatusRadioGroup';
import { Input, Textarea } from '@/shared/ui';
import { forwardRef, useImperativeHandle } from 'react';
import { useProjectAboutTabController } from '../../model/hooks/use-project-about-tab';
import type { ProjectAboutTabHandle } from './types/settings.types';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import { useTranslation } from 'react-i18next';

interface ProjectAboutTabProps {
  projectId: string;
  project: ProjectDTO;
  onLoadingChange?: (isLoading: boolean) => void;
  onDirtyChange?: (isDirty: boolean) => void;
  readOnly?: boolean;
}

/**
 * Рендерит вкладку "О проекте" и наружу отдаёт imperative-методы сохранения формы.
 * @param projectId Идентификатор проекта для submit-логики и обновления данных.
 * @returns JSX формы вкладки с редактированием основной информации проекта.
 */
export const ProjectAboutTab = forwardRef<ProjectAboutTabHandle, ProjectAboutTabProps>(
  ({ projectId, project, onLoadingChange, onDirtyChange, readOnly = false }, ref) => {
    const { t } = useTranslation('project');

    const { register, control, submit, resetToLastSaved, handleFormSubmit } = useProjectAboutTabController({
      projectId,
      project,
      onLoadingChange,
      onDirtyChange,
      readOnly,
    });

    useImperativeHandle(
      ref,
      () => ({
        submit,
        resetToLastSaved,
      }),
      [resetToLastSaved, submit],
    );

    return (
      <form
        id="project-about-form"
        onSubmit={handleFormSubmit}
        className="flex h-full min-h-[400px] flex-col gap-5"
      >
        {/* Заголовок */}
        <ProjectInfoHeader
          title={t('form.info_title')}
          description={t('form.about_description')}
          className="flex w-full flex-col items-start justify-start gap-2.5"
          titleClassName="uppercase text-sm sm:text-sm"
          descriptionClassName="w-full font-inter text-xs font-medium leading-4 text-text-secondary"
        />

        {/* Форма */}
        <div className="flex flex-1 flex-col items-start justify-start gap-5 self-stretch">
          {/* Название проекта */}
          <ProjectFormField label={t('form.fields.name')}>
            <Input {...register('name')} placeholder={t('form.placeholders.name')} disabled={readOnly} />
          </ProjectFormField>

          {/* Краткое описание */}
          <ProjectFormField label={t('form.fields.description')}>
            <Textarea
              {...register('description')}
              placeholder={t('form.placeholders.description_hint')}
              className="min-h-[120px]"
              disabled={readOnly}
            />
          </ProjectFormField>

          {/* Статус проекта */}
          <ProjectStatusRadioGroup control={control} name="status" disabled={readOnly} />
        </div>
      </form>
    );
  },
);

ProjectAboutTab.displayName = 'ProjectAboutTab';
