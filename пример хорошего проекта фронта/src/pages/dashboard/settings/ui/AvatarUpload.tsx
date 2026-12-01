import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import EditPenIcon from '@/assets/icons/Edit.svg?react';
import { Loader, UserAvatar } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useSettingsUploadAvatarMutation } from '../model/api/mutations';
import { getAvatarUploadErrorMessageKey, isAvatarUploadFile } from '../model/utils/avatar-upload';

/**
 * Отрисовывает загрузку аватара в настройках профиля и связывает её с мутацией обновления.
 * Возвращает JSX блока загрузки с текущим состоянием отправки файла.
 */
export const AvatarUpload = () => {
  const { t } = useTranslation('settings');
  const { uploadAvatar, isPending } = useSettingsUploadAvatarMutation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelection = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      event.target.value = '';
      return;
    }

    if (!isAvatarUploadFile(file)) {
      toast.error(t('messages.avatar_invalid_format_or_too_large'));
      event.target.value = '';
      return;
    }

    void uploadAvatar(file)
      .then(() => {
        toast.success(t('messages.avatar_upload_success'));
      })
      .catch((error) => {
        toast.error(t(getAvatarUploadErrorMessageKey(error)));
      });

    event.target.value = '';
  };

  const handleTriggerFileDialog = () => {
    if (isPending) {
      return;
    }

    fileInputRef.current?.click();
  };

  return (
    <div className="flex items-center gap-8">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/gif"
        disabled={isPending}
        onChange={handleFileSelection}
        className="hidden"
      />

      <button
        type="button"
        className={cn('relative', isPending ? 'cursor-not-allowed' : 'cursor-pointer')}
        onClick={handleTriggerFileDialog}
        aria-busy={isPending}
        disabled={isPending}
      >
        <UserAvatar size="lg" imageClassName="cursor-pointer" fallbackClassName="text-3xl" />
        <div
          className={cn(
            'absolute right-1 bottom-2 flex size-5.5 items-center justify-center',
            'cursor-pointer rounded-full bg-primary',
          )}
        >
          {isPending ? (
            <Loader theme="primary" size="small" classNameIcon="size-3.5 text-white" />
          ) : (
            <EditPenIcon className="text-black" />
          )}
        </div>
      </button>
    </div>
  );
};
