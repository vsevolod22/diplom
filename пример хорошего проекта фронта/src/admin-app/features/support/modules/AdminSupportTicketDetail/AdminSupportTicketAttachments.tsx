import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { Button, Spinner } from '@/shared/ui';
import type { AdminAppSupportTicket } from '../../model/form/schema';
import { downloadAdminSupportAttachment } from '../../model/utils/attachment-download';
import {
  formatAdminSupportAttachmentTypeLabel,
  resolveAdminSupportAttachmentPreview,
} from '../../model/utils/attachment-preview';
import {
  AdminSupportAttachmentPreviewDialog,
  type AdminSupportAttachmentPreviewState,
} from './AdminSupportAttachmentPreviewDialog';

interface AdminSupportTicketAttachmentsProps {
  attachments: AdminAppSupportTicket['files'];
}

const openAdminSupportAttachmentInNewTab = (fileUrl: string) => {
  const openedWindow = window.open(fileUrl, '_blank', 'noopener,noreferrer');

  if (openedWindow) {
    openedWindow.opener = null;
  }
};

export const AdminSupportTicketAttachments = ({ attachments }: AdminSupportTicketAttachmentsProps) => {
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadingAttachmentKeys, setDownloadingAttachmentKeys] = useState<Set<string>>(() => new Set());
  const [previewAttachment, setPreviewAttachment] = useState<AdminSupportAttachmentPreviewState | null>(null);

  const handleDownload = async ({
    fileName,
    fileUrl,
    key,
  }: {
    fileName: string;
    fileUrl: string;
    key: string;
  }) => {
    setDownloadError(null);
    setDownloadingAttachmentKeys((currentKeys) => new Set(currentKeys).add(key));

    try {
      await downloadAdminSupportAttachment({ fileName, fileUrl });
    } catch {
      setDownloadError('Не удалось скачать файл. Попробуйте ещё раз.');
    } finally {
      setDownloadingAttachmentKeys((currentKeys) => {
        const nextKeys = new Set(currentKeys);
        nextKeys.delete(key);
        return nextKeys;
      });
    }
  };

  const handlePreview = ({
    fileName,
    fileType,
    fileUrl,
  }: {
    fileName: string;
    fileType?: string;
    fileUrl: string;
  }) => {
    if (!fileUrl) {
      return;
    }

    const preview = resolveAdminSupportAttachmentPreview({
      contentType: fileType,
      fileName,
      fileUrl,
    });

    if (preview.action === 'new-tab') {
      openAdminSupportAttachmentInNewTab(fileUrl);
      return;
    }

    setPreviewAttachment({
      fileName,
      fileTypeLabel: formatAdminSupportAttachmentTypeLabel({
        contentType: fileType,
        fileName,
        fileUrl,
      }),
      fileUrl,
      preview,
    });
  };

  return (
    <>
      <section className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs uppercase tracking-[0.14em] text-text-secondary">Вложения</div>
          <div className="text-xs text-text-secondary">{attachments.length} шт.</div>
        </div>
        {attachments.length > 0 ? (
          <div className="mt-3 space-y-2">
            {attachments.map((attachment, index) => {
              const fileUrl = attachment.url.trim();
              const fileName = attachment.name || `Файл ${index + 1}`;
              const fileType = attachment.content_type?.trim();
              const fileTypeLabel = formatAdminSupportAttachmentTypeLabel({
                contentType: fileType,
                fileName,
                fileUrl,
              });
              const attachmentKey = `${fileUrl || fileName}-${index}`;
              const isDownloading = downloadingAttachmentKeys.has(attachmentKey);

              return (
                <div
                  key={attachmentKey}
                  className="flex items-center justify-between gap-3 rounded-lg border border-fill-quaternary/70 bg-fill-primary px-3 py-2 text-sm transition hover:bg-fill-secondary"
                >
                  <button
                    type="button"
                    disabled={!fileUrl}
                    aria-label={`Открыть файл ${fileName}`}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={() => {
                      handlePreview({
                        fileName,
                        fileType,
                        fileUrl,
                      });
                    }}
                  >
                    <FileText className="size-4 shrink-0 text-text-secondary" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-text-quaternary">{fileName}</span>
                      <span className="block truncate text-xs text-text-secondary">{fileTypeLabel}</span>
                    </span>
                  </button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isDownloading || !fileUrl}
                    className="h-8 shrink-0 px-2.5 text-xs"
                    onClick={() => {
                      void handleDownload({
                        fileName,
                        fileUrl,
                        key: attachmentKey,
                      });
                    }}
                  >
                    {isDownloading ? (
                      <>
                        <Spinner className="size-3.5" />
                        Скачиваем
                      </>
                    ) : (
                      <>
                        <Download className="size-3.5" />
                        Скачать
                      </>
                    )}
                  </Button>
                </div>
              );
            })}
            {downloadError ? <div className="text-sm text-rose-200">{downloadError}</div> : null}
          </div>
        ) : (
          <div className="mt-2 text-sm text-text-secondary">Файлов нет.</div>
        )}
      </section>

      <AdminSupportAttachmentPreviewDialog
        attachment={previewAttachment}
        open={Boolean(previewAttachment)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewAttachment(null);
          }
        }}
      />
    </>
  );
};
