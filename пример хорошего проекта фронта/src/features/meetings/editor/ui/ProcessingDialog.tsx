import { Loader } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Dialog, DialogContent, DialogTitle } from '@/shared/ui';

interface ProcessingDialogProps {
  /** Показывает или скрывает блокирующий диалог обработки файла. */
  open: boolean;
}

/**
 * Модальное окно «идет обработка».
 * Используется во время отправки upload-потока, пока запросы не завершены.
 */
export const ProcessingDialog = ({ open }: ProcessingDialogProps) => {
  const { t } = useTranslation('meetings');

  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        className="flex w-75 flex-col items-center justify-center gap-4 rounded-2xl bg-fill-primary px-8 py-6 text-center md:h-55 md:w-150"
      >
        <DialogTitle className="font-semibold text-lg text-text-quaternary md:text-[1.75rem]">
          {t('view.upload.processing')}
        </DialogTitle>
        <Loader className="size-8 animate-spin text-primary md:size-12" />
      </DialogContent>
    </Dialog>
  );
};
