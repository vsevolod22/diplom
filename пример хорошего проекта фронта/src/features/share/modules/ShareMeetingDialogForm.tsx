import { cn } from '@/shared/utils';
import { ActionSelector } from '../ui/ActionSelector';
import { EmailField } from '../ui/EmailField';
import { FileTypeToggle } from '../ui/FileTypeToggle';
import { FormatToggle } from '../ui/FormatToggle';

interface ShareMeetingDialogFormProps {
  isCompact: boolean;
}

// Собирает секции формы шеринга в единую разметку для desktop/mobile.
export const ShareMeetingDialogForm = ({ isCompact }: ShareMeetingDialogFormProps) => {
  return (
    <div className={cn('space-y-6', isCompact && 'space-y-4')}>
      <ActionSelector />
      <FileTypeToggle />
      <FormatToggle />
      <EmailField />
    </div>
  );
};
