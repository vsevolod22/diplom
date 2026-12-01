import { Button } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';

/**
 * Показывает плавающую панель сохранения изменений review-секции встречи.
 * Принимает видимость, callback сохранения и флаг сохранения, возвращает JSX save bar.
 */
export const MeetingSaveBar = ({
  visible,
  onSave,
  isSaving,
}: {
  visible: boolean;
  onSave: () => void;
  isSaving: boolean;
}) => {
  const { t } = useTranslation('meetings');
  if (!visible) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2">
      <Button
        type="button"
        className="pointer-events-auto rounded-full bg-primary px-6 py-2 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover flex items-center gap-2"
        onClick={onSave}
        disabled={isSaving}
        aria-busy={isSaving}
      >
        {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {isSaving ? t('edit_review.saving') : t('view.save_bar.save')}
      </Button>
    </div>
  );
};
