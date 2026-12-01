import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import {
  type ShareMeetingDialogFormValues,
  isShareMeetingDialogSubmitDisabled,
  resolveShareMeetingDialogSubmitLabelKey,
} from '../model/form/share-meeting-dialog-form';

interface ShareMeetingDialogSubmitButtonProps {
  isFullWidth: boolean;
  isBusy: boolean;
}

// Кнопка отправки действия шеринга с вычислением disabled/label из состояния формы.
export const ShareMeetingDialogSubmitButton = ({
  isFullWidth,
  isBusy,
}: ShareMeetingDialogSubmitButtonProps) => {
  const { t } = useTranslation('share');
  const { control } = useFormContext<ShareMeetingDialogFormValues>();
  const action = useWatch({ control, name: 'action' });
  const email = useWatch({ control, name: 'email' });
  const isDisabled = isShareMeetingDialogSubmitDisabled({
    action,
    email,
    isBusy,
  });

  return (
    <div className={cn('mb-0 flex gap-3', isFullWidth && 'p-0')}>
      <Button
        type="submit"
        variant="primary"
        disabled={isDisabled}
        className={cn(
          'ml-auto px-5 py-2.5 font-semibold text-on-primary text-sm',
          isFullWidth && 'w-full justify-center text-base',
        )}
      >
        {t(resolveShareMeetingDialogSubmitLabelKey(action))}
      </Button>
    </div>
  );
};
