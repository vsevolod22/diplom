import { type ComponentProps } from 'react';

import { MeetingBasicInfo, MeetingFormActions } from '@/features/meetings/form';
import { Button, FormError } from '@/shared/ui';

import { MeetingSettingsSkeleton } from '../../ui/MeetingSettingsSkeleton/MeetingSettingsSkeleton';

interface MeetingSettingsDialogBodyProps {
  isMeetingNotFound: boolean;
  shouldShowSkeleton: boolean;
  handleClose: () => void;
  meetingBasicInfoProps: ComponentProps<typeof MeetingBasicInfo>;
  meetingFormActionsProps: ComponentProps<typeof MeetingFormActions>;
  canEdit: boolean;
  showProjectField: boolean;
  isDeleting: boolean;
  canDelete: boolean;
  disabledReason?: string;
  errorMessage?: string;
  onRequestDelete: () => void;
  notFoundTitle: string;
  closeLabel: string;
  deleteLabel: string;
}

export const MeetingSettingsDialogBody = ({
  isMeetingNotFound,
  shouldShowSkeleton,
  handleClose,
  meetingBasicInfoProps,
  meetingFormActionsProps,
  canEdit,
  showProjectField,
  isDeleting,
  canDelete,
  disabledReason,
  errorMessage,
  onRequestDelete,
  notFoundTitle,
  closeLabel,
  deleteLabel,
}: MeetingSettingsDialogBodyProps) => {
  if (isMeetingNotFound) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-6 text-center">
        <h3 className="font-semibold text-lg text-text-tertiary">{notFoundTitle}</h3>
        <Button variant="secondary" type="button" onClick={handleClose} className="px-6">
          {closeLabel}
        </Button>
      </div>
    );
  }

  if (shouldShowSkeleton) {
    return <MeetingSettingsSkeleton />;
  }

  return (
    <div className="flex flex-col gap-6">
      <MeetingBasicInfo {...meetingBasicInfoProps} readOnly={!canEdit} showProjectField={showProjectField} />
      <MeetingFormActions
        {...meetingFormActionsProps}
        readOnly={!canEdit}
        primaryActionDisabled={!canEdit || meetingFormActionsProps.primaryActionDisabled || isDeleting}
        disabledReason={disabledReason}
        cancelText={deleteLabel}
        cancelVariant="destructive"
        cancelDisabled={isDeleting || !canDelete}
        onCancel={() => canEdit && onRequestDelete()}
      />
      <FormError message={errorMessage} className="text-center" />
    </div>
  );
};
