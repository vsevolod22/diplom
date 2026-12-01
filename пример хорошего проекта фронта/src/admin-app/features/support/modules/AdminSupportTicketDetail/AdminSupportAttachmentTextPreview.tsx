import { useEffect, useState } from 'react';
import { FileWarning } from 'lucide-react';
import { Button, Spinner } from '@/shared/ui';
import { Response } from '@/shared/ui/Response/Response';
import { decodeAdminSupportAttachmentText } from '../../model/utils/attachment-text-decoder';

type AdminSupportAttachmentTextPreviewMode = 'markdown' | 'text';

interface AdminSupportAttachmentTextPreviewProps {
  fileName: string;
  mode: AdminSupportAttachmentTextPreviewMode;
  previewUrl: string;
}

type AdminSupportAttachmentTextPreviewState =
  | { status: 'loading' }
  | { content: string; status: 'ready' }
  | { status: 'error' };

const getPreviewErrorMessage = (mode: AdminSupportAttachmentTextPreviewMode) =>
  mode === 'markdown' ? 'Не удалось открыть markdown-файл.' : 'Не удалось открыть текстовый файл.';

export const AdminSupportAttachmentTextPreview = ({
  fileName,
  mode,
  previewUrl,
}: AdminSupportAttachmentTextPreviewProps) => {
  const [previewState, setPreviewState] = useState<AdminSupportAttachmentTextPreviewState>({
    status: 'loading',
  });

  useEffect(() => {
    const controller = new AbortController();

    setPreviewState({ status: 'loading' });

    const loadPreview = async () => {
      try {
        const response = await fetch(previewUrl, { signal: controller.signal });

        if (!response.ok) {
          throw new Error('Attachment text preview failed');
        }

        const buffer = await response.arrayBuffer();
        const content = decodeAdminSupportAttachmentText(buffer, response.headers.get('content-type'));

        if (!controller.signal.aborted) {
          setPreviewState({ content, status: 'ready' });
        }
      } catch {
        if (!controller.signal.aborted) {
          setPreviewState({ status: 'error' });
        }
      }
    };

    void loadPreview();

    return () => {
      controller.abort();
    };
  }, [previewUrl]);

  if (previewState.status === 'loading') {
    return (
      <div className="flex size-full items-center justify-center bg-white text-zinc-950">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (previewState.status === 'error') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-fill-primary px-6 text-center">
        <div className="flex size-12 items-center justify-center rounded-full border border-fill-quaternary bg-fill-secondary">
          <FileWarning className="size-5 text-text-secondary" />
        </div>
        <div>
          <div className="text-base font-semibold text-text-quaternary">Предпросмотр недоступен</div>
          <p className="mt-1 max-w-md text-sm leading-6 text-text-secondary">
            {getPreviewErrorMessage(mode)}
          </p>
        </div>
        <Button asChild variant="secondary" size="sm">
          <a href={previewUrl} target="_blank" rel="noreferrer">
            Открыть в новой вкладке
          </a>
        </Button>
      </div>
    );
  }

  if (mode === 'markdown') {
    return (
      <div className="size-full overflow-auto bg-white text-zinc-950">
        <article className="mx-auto min-h-full w-full max-w-5xl px-5 py-8 sm:px-8 lg:px-12">
          <Response className="max-w-none text-[15px] leading-7 text-zinc-950 [&_a]:text-primary [&_blockquote]:my-5 [&_blockquote]:border-l-4 [&_blockquote]:border-zinc-300 [&_blockquote]:pl-4 [&_code]:text-zinc-950 [&_h1]:mt-0 [&_h1]:mb-5 [&_h1]:text-3xl [&_h1]:font-semibold [&_h2]:mt-9 [&_h2]:mb-4 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mt-7 [&_h3]:mb-3 [&_h3]:text-xl [&_h3]:font-semibold [&_hr]:my-8 [&_hr]:border-zinc-200 [&_li]:my-1 [&_ol]:my-4 [&_p]:my-4 [&_pre]:text-zinc-950 [&_table]:my-5 [&_table]:w-full [&_td]:border [&_td]:border-zinc-200 [&_td]:p-2 [&_th]:border [&_th]:border-zinc-200 [&_th]:bg-zinc-100 [&_th]:p-2 [&_ul]:my-4">
            {previewState.content}
          </Response>
        </article>
      </div>
    );
  }

  return (
    <div className="size-full overflow-auto bg-white text-zinc-950">
      <pre
        aria-label={`Содержимое файла ${fileName}`}
        className="min-h-full whitespace-pre-wrap px-5 py-8 font-mono text-sm leading-6 sm:px-8 lg:px-12"
      >
        {previewState.content}
      </pre>
    </div>
  );
};
