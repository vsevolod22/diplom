import { CheckCircle2, Paperclip } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/shared/ui';

interface UploadMeetingAttachFileButtonProps {
  /** Показывает, выбран ли файл для загрузки. */
  isFileAttached: boolean;
  /** Открывает диалог выбора файла. */
  onClick: () => void;
}

/**
 * Кнопка в шапке upload-страницы для выбора/замены файла.
 */
export const UploadMeetingAttachFileButton = ({
  isFileAttached,
  onClick,
}: UploadMeetingAttachFileButtonProps) => {
  const { t } = useTranslation('meetings');

  return (
    <Button type="button" onClick={onClick} variant={isFileAttached ? 'secondary' : 'default'}>
      {isFileAttached ? <CheckCircle2 className="size-4" /> : <Paperclip className="size-4" />}
      <span>
        {isFileAttached
          ? t('view.upload.upload_button.attached')
          : t('view.upload.upload_button.attach')}
      </span>
    </Button>
  );
};
