import { useCurrentUser } from '@/features/auth';
import { useIsMobile } from '@/shared/hooks/useMobile/useMobile';
import { setFormRootServerError } from '@/shared/utils';
import { useCallback } from 'react';
import { FormProvider } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { type SupportRequestFormValues, useSupportRequestForm } from '../../model/form/support-request-form';
import { prepareSupportRequestMutationRequest, useSupportRequestMutation } from '../../model/api/mutations';
import { selectHelpCenterCloseSupport } from '../../model/store/selectors';
import { useHelpCenterFlowStore } from '../../model/store/store';
import { SupportRequestFormFields } from '../../ui/SupportRequestFormFields/SupportRequestFormFields';
import { SupportRequestFormShell } from '../../ui/SupportRequestFormShell/SupportRequestFormShell';

/**
 * Отрисовывает модальное окно обращения в поддержку с общей формой для desktop и mobile.
 * @returns Диалог или мобильный экран с формой обращения.
 */
export const SupportModal = () => {
  const { t } = useTranslation('help-center');
  const { user } = useCurrentUser();
  const isMobile = useIsMobile();

  const { isSubmitting, submitSupportRequest } = useSupportRequestMutation();
  const closeSupport = useHelpCenterFlowStore(selectHelpCenterCloseSupport);

  const form = useSupportRequestForm();
  const { clearErrors, reset, setError } = form;

  /**
   * Собирает transport payload и отправляет обращение в поддержку.
   */
  const handleValidSubmit = useCallback(
    async (values: SupportRequestFormValues) => {
      // Сначала очищаем root-ошибку, чтобы не показывать устаревшее сообщение.
      clearErrors('root');
      try {
        const request = prepareSupportRequestMutationRequest({ values, user });
        await submitSupportRequest({ data: request });
        toast.success(t('success.request_sent', { defaultValue: 'Обращение отправлено' }));
        closeSupport();
        reset();
      } catch {
        setFormRootServerError({
          setError,
          message: 'errors.submit_failed',
          toastMessage: t('errors.submit_failed', {
            defaultValue: 'Не удалось отправить обращение. Попробуйте позже.',
          }),
        });
      }
    },
    [clearErrors, closeSupport, reset, setError, submitSupportRequest, t, user],
  );

  return (
    <FormProvider {...form}>
      <SupportRequestFormShell
        isMobile={isMobile}
        isSubmitting={isSubmitting}
        title={t('support_modal.title')}
        description={t('support_modal.description')}
        onSubmit={form.handleSubmit(handleValidSubmit)}
      >
        <SupportRequestFormFields isSubmitting={isSubmitting} />
      </SupportRequestFormShell>
    </FormProvider>
  );
};
