import Settings from '@/assets/icons/Settings.svg?react';
import { MeetingParticipantsDialog } from '@/features/meetings';
import { ShareMeetingDialog } from '@/features/share';
import ArrowDown from '@/shared/assets/icons/ArrowDown.svg?react';
import { Button } from '@/shared/ui';
import { Share2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { MeetingDetails } from '../model/types';

interface MobileMeetingActionsProps {
  meeting: MeetingDetails;
  onOpenSettings: () => void;
  defaultShareOpen?: boolean;
  defaultParticipantsOpen?: boolean;
}

/**
 * Отрисовывает мобильную панель действий страницы встречи.
 * Принимает callbacks действий и возвращает JSX блока мобильных кнопок.
 */
export const MobileMeetingActions = ({
  meeting,
  onOpenSettings,
  defaultShareOpen = false,
  defaultParticipantsOpen = false,
}: MobileMeetingActionsProps) => {
  const { t } = useTranslation('meetings');
  const shareTriggerRef = useRef<HTMLButtonElement | null>(null);
  const participantsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const hasOpenedShareRef = useRef(false);
  const hasOpenedParticipantsRef = useRef(false);

  useEffect(() => {
    if (defaultShareOpen && !hasOpenedShareRef.current) {
      hasOpenedShareRef.current = true;
      queueMicrotask(() => shareTriggerRef.current?.click());
    }
  }, [defaultShareOpen]);

  useEffect(() => {
    if (defaultParticipantsOpen && !hasOpenedParticipantsRef.current) {
      hasOpenedParticipantsRef.current = true;
      queueMicrotask(() => participantsTriggerRef.current?.click());
    }
  }, [defaultParticipantsOpen]);

  return (
    <div className="flex items-center gap-3">
      <ShareMeetingDialog
        meetingId={meeting.id}
        meetingTitle={meeting.title}
        trigger={
          <Button ref={shareTriggerRef}>
            <Share2 className="hidden size-4 sm:block" />
            {t('view.mobile_actions.share')}
          </Button>
        }
      />
      <MeetingParticipantsDialog
        meetingId={meeting.id}
        projectId={meeting.projectId}
        companyId={meeting.companyId}
        meetingTitle={meeting.title}
        badgeText={t('meeting_dialogs.participants.badge_text')}
        trigger={
          <Button ref={participantsTriggerRef} variant="secondary">
            {t('meeting_dialogs.participants.title')}
            <ArrowDown className="hidden sm:block" />
          </Button>
        }
      />
      <Button variant="secondary" onClick={onOpenSettings}>
        <Settings className="hidden size-4 sm:block fill-foreground" />
        {t('view.mobile_actions.settings')}
      </Button>
    </div>
  );
};
