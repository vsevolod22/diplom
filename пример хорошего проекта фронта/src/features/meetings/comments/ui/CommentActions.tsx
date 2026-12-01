import { Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CommentActionsProps } from '../model/types/comments-sidebar-ui.types';

export const CommentActions = ({ onEdit, onDelete }: CommentActionsProps) => {
  const { t } = useTranslation('meetings');
  if (!onEdit && !onDelete) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute right-3 top-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
      <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-fill-tertiary bg-fill-secondary px-1 py-1 shadow-[0px_6px_16px_rgba(14,18,26,0.28)]">
        {onEdit ? (
          <button
            type="button"
            onClick={onEdit}
            aria-label={t('comments.edit')}
            className="flex size-7 items-center justify-center rounded-md text-secondary transition-colors hover:bg-fill-tertiary hover:text-primary"
          >
            <Pencil className="size-3.5" />
          </button>
        ) : null}
        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            aria-label={t('comments.delete')}
            className="flex size-7 items-center justify-center rounded-md text-secondary transition-colors hover:bg-fill-tertiary hover:text-danger"
          >
            <Trash2 className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
};
