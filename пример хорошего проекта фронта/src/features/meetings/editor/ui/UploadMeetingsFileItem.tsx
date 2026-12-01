import { Button, FileUploadItem, FileUploadItemDelete, FileUploadItemPreview } from '@/shared/ui';
import { cn, formatFileSize } from '@/shared/utils';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface UploadMeetingFileItemProps {
  file: File;
}

export const UploadMeetingFileItem = ({ file }: UploadMeetingFileItemProps) => {
  const { t } = useTranslation('meetings');
  return (
    <FileUploadItem
      value={file}
      className="flex w-full max-w-full flex-col items-stretch overflow-hidden rounded-md border border-border bg-fill-secondary p-2"
    >
      <div className="flex w-full items-center gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 max-md:max-w-75">
          <FileUploadItemPreview className={cn('size-7 border-none transition-opacity [&>svg]:size-5')} />
          <span className="min-w-0 flex-1 truncate font-medium text-sm leading-4">{file.name}</span>
          <span className="shrink-0 font-extrabold text-primary text-sm leading-4">
            {formatFileSize(file.size)}
          </span>
        </div>
        <FileUploadItemDelete asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-6 rounded-full text-text-secondary hover:bg-fill-secondary"
            aria-label={t('upload.aria.delete_file')}
          >
            <X className="size-4" />
          </Button>
        </FileUploadItemDelete>
      </div>
    </FileUploadItem>
  );
};
