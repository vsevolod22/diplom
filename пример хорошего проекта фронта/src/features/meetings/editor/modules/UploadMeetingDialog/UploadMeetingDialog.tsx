import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FileUpload,
  FileUploadDropzone,
  FileUploadList,
  FileUploadTrigger,
} from '@/shared/ui';
import { Upload } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { ACCEPT_ATTRIBUTE, MAX_FILE_SIZE_BYTES } from '../../model/constants';
import { UploadMeetingFileItem } from '../../ui/UploadMeetingsFileItem';
import { useTranslation } from 'react-i18next';

export interface UploadMeetingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: File | null;
  onChange: (file: File | null) => void;
}

interface UploadMeetingDropzoneBodyProps {
  hasValue: boolean;
  translate: (key: string) => string;
}

const UPLOAD_MEETING_DROPZONE_DESCRIPTION_KEYS = [
  'upload.drop.max_size',
  'upload.drop.supported_title',
  'upload.drop.supported_audio',
  'upload.drop.supported_video',
] as const;

const UploadMeetingDropzoneBody = ({ hasValue, translate }: UploadMeetingDropzoneBodyProps) => {
  if (hasValue) {
    return (
      <FileUploadTrigger asChild>
        <Button variant="outline" size="sm" className="mt-2 w-fit bg-background-secondary duration-200">
          {translate('upload.drop.replace')}
        </Button>
      </FileUploadTrigger>
    );
  }

  const [, ...supportedKeyList] = UPLOAD_MEETING_DROPZONE_DESCRIPTION_KEYS;

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-sm text-text-secondary leading-4">{translate('upload.drop.max_size')}</p>
      <div className="flex flex-col items-center gap-1">
        {supportedKeyList.map((key) => (
          <p key={key} className="text-sm text-text-secondary leading-4">
            {translate(key)}
          </p>
        ))}
      </div>
    </div>
  );
};

export const UploadMeetingDialog = ({ open, onOpenChange, value, onChange }: UploadMeetingDialogProps) => {
  const { t } = useTranslation('meetings');
  const files = useMemo(() => (value ? [value] : []), [value]);

  const handleValueChange = useCallback(
    (nextFiles: File[]) => {
      onChange(nextFiles[nextFiles.length - 1] ?? null);
    },
    [onChange],
  );

  const handleFileReject = useCallback(
    (_file: File, message: string) => {
      toast.error(message || t('upload.toast_invalid'));
    },
    [t],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col gap-10 sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{t('upload.title')}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FileUpload
            value={files}
            onValueChange={handleValueChange}
            multiple={false}
            accept={ACCEPT_ATTRIBUTE}
            maxSize={MAX_FILE_SIZE_BYTES}
            onFileReject={handleFileReject}
          >
            <FileUploadDropzone className="grid place-items-center border border-border border-dashed">
              <div className="flex flex-col gap-2">
                <div className="flex flex-col items-center gap-2">
                  <Upload className="size-8" />
                  <p className="font-semibold text-lg">
                    {t(Boolean(value) ? 'upload.drop.uploaded' : 'upload.drop.placeholder')}
                  </p>
                </div>
                <UploadMeetingDropzoneBody hasValue={Boolean(value)} translate={t} />
              </div>
            </FileUploadDropzone>
            <FileUploadList>
              {files.map((file) => (
                <UploadMeetingFileItem key={`${file.name}-${file.lastModified}`} file={file} />
              ))}
            </FileUploadList>
          </FileUpload>
        </div>

        <DialogFooter className="flex flex-1">
          <Button className="w-full" onClick={() => onOpenChange(false)}>
            {t('upload.attach')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
