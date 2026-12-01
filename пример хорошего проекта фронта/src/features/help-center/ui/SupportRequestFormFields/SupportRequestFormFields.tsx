import {
  Button,
  DialogFooter,
  FileUpload,
  FileUploadList,
  FileUploadTrigger,
  FormError,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/shared/ui';
import { getFormErrorMessage, getFormRootErrorMessage, translateFormErrorMessage } from '@/shared/utils';
import { LoaderCircle, Plus } from 'lucide-react';
import { useCallback } from 'react';
import { Controller, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { HELP_CENTER_TOPIC_OPTIONS } from '../../model/constants/faq';
import {
  type SupportRequestFormValues,
  SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES,
  SUPPORT_REQUEST_ATTACHMENT_SIZE_MB,
} from '../../model/form/support-request-form';
import {
  resolveSupportRequestFileChange,
  resolveSupportRequestFileRejectMessage,
} from '../../model/utils/support-request-file-state';
import { SupportFileUpload } from '../SupportFileUpload/SupportFileUpload';

interface SupportRequestFormFieldsProps {
  isSubmitting: boolean;
}

/**
 * Отрисовывает поля формы обращения в поддержку.
 * @returns Поля темы/описания, вложения и действия формы.
 */
export const SupportRequestFormFields = ({ isSubmitting }: SupportRequestFormFieldsProps) => {
  const { t } = useTranslation('help-center');
  const { clearErrors, control, register, setError, setValue } = useFormContext<SupportRequestFormValues>();
  const { errors } = useFormState({ control });

  const files = useWatch({ control, name: 'files' }) ?? [];

  const handleFileChange = useCallback(
    (nextRawFiles: File[]) => {
      const { errorMessageKey, nextFiles } = resolveSupportRequestFileChange({
        files: nextRawFiles,
        maxAttachmentSizeBytes: SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES,
      });

      setValue('files', nextFiles, { shouldDirty: true, shouldValidate: true });

      if (errorMessageKey) {
        setError('files', {
          type: 'validate',
          message: errorMessageKey,
        });
        return;
      }

      clearErrors('files');
    },
    [clearErrors, setError, setValue],
  );

  const handleFileReject = useCallback(
    (_file: File, message: string) => {
      setError('files', {
        type: 'validate',
        message: resolveSupportRequestFileRejectMessage(message),
      });
    },
    [setError],
  );

  const translateError = (message: unknown) => translateFormErrorMessage(message, t);
  const rootErrorMessage = translateFormErrorMessage(getFormRootErrorMessage(errors.root), t);

  return (
    <FileUpload
      value={files}
      onValueChange={handleFileChange}
      multiple
      maxSize={SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES}
      onFileReject={handleFileReject}
      disabled={isSubmitting}
      className="flex flex-1 flex-col justify-between"
    >
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-2.5">
          <span className="text-sm font-medium text-text-tertiary">{t('support_modal.topic_label')}</span>
          <Controller
            control={control}
            name="tema"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} disabled={isSubmitting}>
                <SelectTrigger>
                  <SelectValue placeholder={t('support_modal.topic_placeholder')} />
                </SelectTrigger>
                <SelectContent>
                  {HELP_CENTER_TOPIC_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FormError message={translateError(errors.tema?.message)} />
        </div>
        <div className="flex flex-col gap-2">
          <div className="text-sm font-semibold text-text-tertiary">{t('support_modal.content_label')}</div>
          <Textarea
            className="min-h-45 bg-background placeholder:font-semibold"
            placeholder={t('support_modal.content_placeholder')}
            disabled={isSubmitting}
            {...register('content')}
          />
          <FormError message={translateError(errors.content?.message)} />
        </div>
        <div className="flex flex-col gap-3">
          {files.length > 0 && (
            <FileUploadList className="flex flex-col gap-2">
              {files.map((file, index) => (
                <SupportFileUpload
                  key={`${file.name}-${file.lastModified}-${file.size}-${index}`}
                  file={file}
                  isDisabled={isSubmitting}
                />
              ))}
            </FileUploadList>
          )}
          <p className="text-sm font-medium text-text-secondary sm:text-sm">
            {t('support_modal.file_max_size', { size: SUPPORT_REQUEST_ATTACHMENT_SIZE_MB })}
          </p>
          <FormError
            message={translateFormErrorMessage(getFormErrorMessage(errors.files?.message), (messageKey) =>
              t(messageKey, { size: SUPPORT_REQUEST_ATTACHMENT_SIZE_MB }),
            )}
          />
        </div>
      </div>
      <FormError message={rootErrorMessage} />
      <DialogFooter className="mt-2 gap-3 max-sm:mb-4 sm:items-center sm:justify-end">
        <div className="flex flex-row justify-end gap-3 sm:items-center">
          <FileUploadTrigger asChild>
            <Button type="button" variant="secondary" className="sm:w-auto" disabled={isSubmitting}>
              {t('support_modal.add_file')}
              <Plus className="size-5" />
            </Button>
          </FileUploadTrigger>
          <Button type="submit" disabled={isSubmitting} className="sm:w-auto">
            {isSubmitting ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {isSubmitting ? t('support_modal.submitting') : t('support_modal.submit')}
          </Button>
        </div>
      </DialogFooter>
    </FileUpload>
  );
};
