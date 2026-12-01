import { lazy, Suspense, useEffect, useState } from 'react';
import { Download, FileWarning } from 'lucide-react';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Spinner } from '@/shared/ui';
import { downloadAdminSupportAttachment } from '../../model/utils/attachment-download';
import type { AdminSupportAttachmentPreviewDescriptor } from '../../model/utils/attachment-preview';

const AdminSupportAttachmentVideoPreview = lazy(() =>
  import('./AdminSupportAttachmentVideoPreview').then((module) => ({
    default: module.AdminSupportAttachmentVideoPreview,
  })),
);

const AdminSupportAttachmentTextPreview = lazy(() =>
  import('./AdminSupportAttachmentTextPreview').then((module) => ({
    default: module.AdminSupportAttachmentTextPreview,
  })),
);

export interface AdminSupportAttachmentPreviewState {
  fileName: string;
  fileTypeLabel: string;
  fileUrl: string;
  preview: AdminSupportAttachmentPreviewDescriptor;
}

interface AdminSupportAttachmentPreviewDialogProps {
  attachment: AdminSupportAttachmentPreviewState | null;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

const renderAdminSupportAttachmentPreview = (attachment: AdminSupportAttachmentPreviewState) => {
  const previewTitle = `Предпросмотр файла ${attachment.fileName}`;

  if (attachment.preview.kind === 'video') {
    return (
      <Suspense
        fallback={
          <div className="flex size-full items-center justify-center bg-black text-white">
            <Spinner className="size-6" />
          </div>
        }
      >
        <AdminSupportAttachmentVideoPreview
          fileName={attachment.fileName}
          previewUrl={attachment.preview.previewUrl}
          sourceType={attachment.preview.sourceType}
        />
      </Suspense>
    );
  }

  if (attachment.preview.kind === 'image') {
    return (
      <div className="flex size-full items-center justify-center overflow-auto bg-black/20 p-4">
        <img
          src={attachment.preview.previewUrl}
          alt={attachment.fileName}
          className="max-h-full max-w-full rounded-lg object-contain shadow-[0_18px_40px_rgba(0,0,0,0.28)]"
        />
      </div>
    );
  }

  if (attachment.preview.kind === 'office' || attachment.preview.kind === 'pdf') {
    return (
      <iframe
        title={previewTitle}
        src={attachment.preview.previewUrl}
        className="size-full border-0 bg-white"
        allow="fullscreen"
        allowFullScreen
        loading="lazy"
      />
    );
  }

  if (attachment.preview.kind === 'markdown' || attachment.preview.kind === 'text') {
    return (
      <Suspense
        fallback={
          <div className="flex size-full items-center justify-center bg-white text-zinc-950">
            <Spinner className="size-6" />
          </div>
        }
      >
        <AdminSupportAttachmentTextPreview
          fileName={attachment.fileName}
          mode={attachment.preview.kind === 'markdown' ? 'markdown' : 'text'}
          previewUrl={attachment.preview.previewUrl}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full border border-fill-quaternary bg-fill-secondary">
        <FileWarning className="size-5 text-text-secondary" />
      </div>
      <div>
        <div className="text-base font-semibold text-text-quaternary">Предпросмотр недоступен</div>
        <p className="mt-1 max-w-md text-sm leading-6 text-text-secondary">
          Этот формат нельзя показать во встроенном просмотрщике.
        </p>
      </div>
    </div>
  );
};

export const AdminSupportAttachmentPreviewDialog = ({
  attachment,
  onOpenChange,
  open,
}: AdminSupportAttachmentPreviewDialogProps) => {
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const fileName = attachment?.fileName ?? 'Файл';
  const fileTypeLabel = attachment?.fileTypeLabel ?? 'Файл';

  useEffect(() => {
    setDownloadError(null);
    setIsDownloading(false);
  }, [attachment?.fileUrl]);

  const handleDownload = async () => {
    if (!attachment) {
      return;
    }

    setDownloadError(null);
    setIsDownloading(true);

    try {
      await downloadAdminSupportAttachment({
        fileName: attachment.fileName,
        fileUrl: attachment.fileUrl,
      });
    } catch {
      setDownloadError('Не удалось скачать файл.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[calc(100vh-1.25rem)] max-h-[calc(100vh-1.25rem)] max-w-[min(96rem,calc(100vw-1.25rem))] overflow-hidden border-fill-quaternary bg-fill-primary p-0 [&_[data-slot=dialog-close]]:z-30 [&_[data-slot=dialog-close]]:rounded-lg [&_[data-slot=dialog-close]]:bg-background-secondary/90 [&_[data-slot=dialog-close]]:p-2 [&_[data-slot=dialog-close]]:shadow-[0_10px_24px_rgba(0,0,0,0.22)] sm:h-[min(94vh,62rem)]">
        <DialogTitle className="sr-only">{fileName}</DialogTitle>
        <DialogDescription className="sr-only">{fileTypeLabel}</DialogDescription>

        <div className="absolute top-5 right-[4.25rem] z-20 flex items-center gap-2">
          {downloadError ? (
            <span className="hidden rounded-lg border border-rose-400/30 bg-rose-950/80 px-3 py-2 text-xs font-medium text-rose-100 shadow-[0_10px_24px_rgba(0,0,0,0.22)] sm:inline">
              {downloadError}
            </span>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!attachment || isDownloading}
            className="h-9 px-3 shadow-[0_10px_24px_rgba(0,0,0,0.22)]"
            onClick={() => {
              void handleDownload();
            }}
          >
            {isDownloading ? (
              <>
                <Spinner className="size-4" />
                Скачиваем
              </>
            ) : (
              <>
                <Download className="size-4" />
                Скачать
              </>
            )}
          </Button>
        </div>

        <div className="size-full bg-fill-primary">
          {attachment ? renderAdminSupportAttachmentPreview(attachment) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
};
