interface DownloadAdminSupportAttachmentParams {
  fileName: string;
  fileUrl: string;
}

const triggerAdminSupportAttachmentDownload = (blob: Blob, filename: string) => {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(blobUrl);
};

export const downloadAdminSupportAttachment = async ({
  fileName,
  fileUrl,
}: DownloadAdminSupportAttachmentParams) => {
  const response = await fetch(fileUrl);

  if (!response.ok) {
    throw new Error('Attachment download failed');
  }

  const blob = await response.blob();
  triggerAdminSupportAttachmentDownload(blob, fileName);
};
