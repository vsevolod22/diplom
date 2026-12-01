import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

import type { ProjectDTO } from '@/shared/api/kubb/types';
import { useTranslation } from 'react-i18next';

import { useUpdateProject } from '../api/use-update-project';
import type { ProjectAboutFormValues } from '../form/project-about-form.control';
import { defaultProjectAboutValues, projectAboutFormResolver } from '../form/project-about-form.control';
import { prepareUpdateProjectMutationRequest } from '../utils/submit';
import {
  areProjectAboutValuesEqual,
  mapProjectToAboutFormValues,
  normalizeProjectAboutValues,
  type NormalizedProjectAboutValues,
} from '../utils/project-about-tab';

interface UseProjectAboutTabControllerParams {
  projectId: string;
  project: ProjectDTO;
  onLoadingChange?: (isLoading: boolean) => void;
  onDirtyChange?: (isDirty: boolean) => void;
  readOnly?: boolean;
}

export const useProjectAboutTabController = ({
  projectId,
  project,
  onLoadingChange,
  onDirtyChange,
  readOnly = false,
}: UseProjectAboutTabControllerParams) => {
  const { t } = useTranslation('project');
  const { updateProjectAsync, isPending } = useUpdateProject();

  const statusLabels = useMemo(
    () => ({
      active: t('form.status_options.active'),
      frozen: t('form.status_options.frozen'),
      archive: t('form.status_options.archive'),
    }),
    [t],
  );

  const lastSavedValuesRef = useRef<NormalizedProjectAboutValues | null>(null);
  const previousStatusRef = useRef<ProjectAboutFormValues['status'] | null>(null);
  const dirtyFieldsRef = useRef<Partial<Record<keyof ProjectAboutFormValues, boolean>>>({});
  const suppressNotificationsRef = useRef(false);
  const releaseNotificationsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    register,
    control,
    reset,
    handleSubmit,
    formState: { isDirty, dirtyFields },
  } = useForm<ProjectAboutFormValues>({
    mode: 'onChange',
    defaultValues: defaultProjectAboutValues,
    resolver: projectAboutFormResolver,
  });

  const watchedStatus = useWatch({
    control,
    name: 'status',
    defaultValue: defaultProjectAboutValues.status,
  });

  const releaseNotifications = useCallback(() => {
    if (releaseNotificationsTimerRef.current) {
      clearTimeout(releaseNotificationsTimerRef.current);
    }

    releaseNotificationsTimerRef.current = setTimeout(() => {
      suppressNotificationsRef.current = false;
      releaseNotificationsTimerRef.current = null;
    }, 0);
  }, []);

  useEffect(() => {
    return () => {
      if (releaseNotificationsTimerRef.current) {
        clearTimeout(releaseNotificationsTimerRef.current);
      }
    };
  }, []);

  const applyResetValues = useCallback(
    (values: ProjectAboutFormValues, normalized?: NormalizedProjectAboutValues) => {
      suppressNotificationsRef.current = true;
      reset(values);
      const resolvedNormalized = normalized ?? normalizeProjectAboutValues(values);
      lastSavedValuesRef.current = resolvedNormalized;
      previousStatusRef.current = resolvedNormalized.status;
      dirtyFieldsRef.current = {};
      releaseNotifications();
    },
    [releaseNotifications, reset],
  );

  useEffect(() => {
    const nextValues = mapProjectToAboutFormValues(project);
    const normalized = normalizeProjectAboutValues(nextValues);
    applyResetValues(nextValues, normalized);
  }, [applyResetValues, project]);

  useEffect(() => {
    onLoadingChange?.(isPending);
  }, [isPending, onLoadingChange]);

  useEffect(() => {
    if (!readOnly) {
      onDirtyChange?.(isDirty);
    }
  }, [isDirty, onDirtyChange, readOnly]);

  const updateProjectData = useCallback(
    async (formValues: ProjectAboutFormValues) => {
      const normalized = normalizeProjectAboutValues(formValues);
      const previous = lastSavedValuesRef.current;

      if (areProjectAboutValuesEqual(normalized, lastSavedValuesRef.current)) {
        return true;
      }

      try {
        await updateProjectAsync(
          projectId,
          prepareUpdateProjectMutationRequest({
            values: normalized,
          }),
        );

        lastSavedValuesRef.current = normalized;
        applyResetValues(formValues, normalized);
        const changedFields: string[] = [];
        if (!previous || previous.name !== normalized.name) {
          changedFields.push(t('about.changed_fields.name'));
        }
        if (!previous || previous.description !== normalized.description) {
          changedFields.push(t('about.changed_fields.description'));
        }
        if (!previous || previous.status !== normalized.status) {
          changedFields.push(t('about.changed_fields.status'));
        }
        if (changedFields.length > 0) {
          toast.success(t('about.save.saved_fields', { fields: changedFields.join(', ') }));
        } else {
          toast.success(t('about.save.saved'));
        }

        return true;
      } catch {
        return false;
      }
    },
    [applyResetValues, projectId, t, updateProjectAsync],
  );

  const submit = useCallback(async () => {
    if (readOnly) {
      return false;
    }
    return new Promise<boolean>((resolve) => {
      handleSubmit(
        async (formValues) => {
          const didSave = await updateProjectData(formValues);
          resolve(didSave);
        },
        () => resolve(false),
      )();
    });
  }, [handleSubmit, readOnly, updateProjectData]);

  const resetToLastSaved = useCallback(() => {
    const fallback = lastSavedValuesRef.current ?? normalizeProjectAboutValues(defaultProjectAboutValues);

    applyResetValues(
      {
        name: fallback.name,
        description: fallback.description,
        status: fallback.status,
      },
      fallback,
    );
  }, [applyResetValues]);

  useEffect(() => {
    if (suppressNotificationsRef.current) {
      dirtyFieldsRef.current = dirtyFields;
      return;
    }

    const prevDirty = dirtyFieldsRef.current;
    const messages: string[] = [];

    if (dirtyFields.name && !prevDirty?.name) {
      messages.push(t('about.notifications.name_changed'));
    }
    if (dirtyFields.description && !prevDirty?.description) {
      messages.push(t('about.notifications.description_changed'));
    }

    dirtyFieldsRef.current = dirtyFields;

    messages.forEach((message) => toast.info(message));
  }, [dirtyFields, t]);

  useEffect(() => {
    const currentStatus = (watchedStatus ?? 'active') as ProjectAboutFormValues['status'];

    if (suppressNotificationsRef.current) {
      previousStatusRef.current = currentStatus;
      return;
    }

    if (previousStatusRef.current && previousStatusRef.current !== currentStatus) {
      const label = statusLabels[currentStatus] ?? t('about.notifications.status_changed');
      toast.info(t('about.notifications.status_info', { status: label }));
    }

    previousStatusRef.current = currentStatus;
  }, [statusLabels, t, watchedStatus]);

  const handleFormSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void submit();
    },
    [submit],
  );

  return {
    register,
    control,
    submit,
    resetToLastSaved,
    handleFormSubmit,
  };
};
