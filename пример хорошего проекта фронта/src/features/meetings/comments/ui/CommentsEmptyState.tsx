import { MessageSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const CommentsEmptyState = () => {
  const { t } = useTranslation('meetings');

  return (
    <div className="m-5 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-fill-tertiary bg-fill-secondary/60 px-4 py-10 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-fill-primary">
        <MessageSquare className="size-6 text-secondary" />
      </div>
      <p className="font-semibold text-tertiary">{t('comments.empty_state_title')}</p>
      <p className="text-secondary text-sm">{t('comments.empty_state_description')}</p>
    </div>
  );
};
