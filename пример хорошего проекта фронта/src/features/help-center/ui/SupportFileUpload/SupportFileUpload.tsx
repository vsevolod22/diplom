import { Button, FileUploadItem, FileUploadItemDelete, FileUploadItemPreview } from '@/shared/ui';
import { cn, formatFileSize } from '@/shared/utils';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface SupportFileUploadProps {
  // Файл, который уже находится в списке вложений формы.
  file: File;
  // Нужно ли временно заблокировать удаление файла.
  isDisabled?: boolean;
}

/**
 * Отрисовывает выбранный файл обращения с именем, размером и кнопкой удаления.
 * @param file Выбранный файл, добавленный в форму обращения.
 * @returns Элемент списка загрузки с превью и действием удаления.
 */
export const SupportFileUpload = ({ file, isDisabled = false }: SupportFileUploadProps) => {
  const { t } = useTranslation('help-center');

  return (
    <FileUploadItem
      value={file}
      className="flex w-full flex-col items-center rounded-md border border-border bg-fill-secondary py-2 px-3 max-w-full"
    >
      <div className="flex w-full items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <FileUploadItemPreview className={cn('size-7 border-none transition-opacity [&>svg]:size-5')} />
          <span className="min-w-0 flex-1 truncate font-medium text-sm leading-4 max-w-[85%]">
            {file.name}
          </span>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2.5">
          <span className="font-extrabold text-primary text-sm leading-4 shrink-0">
            {formatFileSize(file.size)}
          </span>
          <FileUploadItemDelete asChild disabled={isDisabled}>
            <Button
              variant="ghost"
              size="icon"
              className="size-6 rounded-full text-text-secondary hover:bg-fill-secondary"
              aria-label={t('files.delete')}
              disabled={isDisabled}
            >
              <X className="size-4" />
            </Button>
          </FileUploadItemDelete>
        </div>
      </div>
    </FileUploadItem>
  );
};
