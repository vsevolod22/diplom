import { getParticipantsBadgeText, MeetingParticipantsDialog } from '@/features/meetings/members';
import type { RefObject } from 'react';
import { ShareMeetingDialog } from '@/features/share';
import type { Meeting } from './MeetingsCard';

interface MeetingActionDialogsProps {
  meeting: Meeting;
  shareTriggerRef: RefObject<HTMLButtonElement | null>;
  participantsTriggerRef: RefObject<HTMLButtonElement | null>;
  onShareOpenChange?: (open: boolean) => void;
  onParticipantsOpenChange?: (open: boolean) => void;
}

/**
 * Подключает share и participants диалоги к скрытым trigger-кнопкам карточки встречи.
 * @param meeting Встреча, для которой открываются связанные диалоги.
 * @returns JSX скрытых dialog-trigger элементов и модалок встречи.
 */
export const MeetingActionDialogs = ({
  meeting,
  shareTriggerRef,
  participantsTriggerRef,
  onShareOpenChange,
  onParticipantsOpenChange,
}: MeetingActionDialogsProps) => (
  <>
    <ShareMeetingDialog
      meetingId={meeting.id}
      meetingTitle={meeting.title}
      onOpenChange={onShareOpenChange}
      trigger={
        <button
          type="button"
          ref={shareTriggerRef}
          className="sr-only"
          onClick={(event) => event.stopPropagation()}
        />
      }
    />
    <MeetingParticipantsDialog
      meetingId={meeting.id}
      projectId={meeting.projectId}
      companyId={meeting.companyId}
      meetingTitle={meeting.title}
      badgeText={getParticipantsBadgeText()}
      onOpenChange={onParticipantsOpenChange}
      trigger={
        <button
          type="button"
          ref={participantsTriggerRef}
          className="sr-only"
          onClick={(event) => event.stopPropagation()}
        />
      }
    />
  </>
);
