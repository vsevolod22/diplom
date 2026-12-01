import { memo } from 'react';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/shared/ui';
import { resolveAiChatHeaderLabels } from '../ai-chat.constants';

interface HeaderBarProps {
  titleText: string;
  onClose: () => void;
  actions?: ReactNode;
}

export const HeaderBar = memo(({ titleText, onClose, actions }: HeaderBarProps) => {
  const { t } = useTranslation('ai-chat');
  const { closeLabel } = resolveAiChatHeaderLabels(t);

  return (
    <div className="flex items-center justify-between border-fill-quaternary border-b px-5 py-4">
      <div className="flex items-center gap-2 text-text-tertiary">
        <span>{titleText}</span>
      </div>
      <div className="flex items-center gap-2">
        {actions}
        <Button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="flex size-6 items-center justify-center rounded-full bg-fill-tertiary text-foreground transition-colors hover:bg-hover-secondary"
        >
          <X className="size-3.5" />
        </Button>
      </div>
    </div>
  );
});

HeaderBar.displayName = 'HeaderBar';
