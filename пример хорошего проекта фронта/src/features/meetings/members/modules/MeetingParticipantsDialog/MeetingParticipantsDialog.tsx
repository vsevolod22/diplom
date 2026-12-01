import {
  ParticipantsColumnsConfig,
  ParticipantSuggestion,
  ParticipantsManager,
} from '@/features/participants';
import { useIsMobile } from '@/shared/hooks';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Separator,
} from '@/shared/ui';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/shared/ui/Drawer/Drawer';
import { cn } from '@/shared/utils';
import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useMeetingParticipantsAdapter } from '../../model/hooks/use-meeting-participants-adapter';
import { MeetingParticipantsDeleteConfirmDialog } from './MeetingParticipantsDeleteConfirmDialog';

export type MeetingParticipantDeleteModel = {
  id: string;
  displayName: string;
};

export interface MeetingParticipantsDialogProps {
  meetingId: string;
  meetingTitle?: string;
  projectId?: string | null;
  companyId?: string | null;
  trigger: ReactNode;
  badgeText?: string;
  searchPlaceholder?: string;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

const meetingParticipantsDialogOpenState = new Map<string, boolean>();

export const MeetingParticipantsDialog = ({
  meetingId,
  projectId,
  companyId,
  trigger,
  badgeText,
  searchPlaceholder,
  className,
  onOpenChange,
}: MeetingParticipantsDialogProps) => {
  const { t } = useTranslation(['meetings', 'project']);
  const [open, setOpen] = useState(() => meetingParticipantsDialogOpenState.get(meetingId) ?? false);
  const [pendingDelete, setPendingDelete] = useState<MeetingParticipantDeleteModel | null>(null);
  const [pendingRemoveParticipantId, setPendingRemoveParticipantId] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const lastPendingDeleteRef = useRef<MeetingParticipantDeleteModel | null>(null);
  const hasParticipantsChangesRef = useRef(false);
  const columnsConfig = useMemo<ParticipantsColumnsConfig>(
    () => ({
      position: { label: t('meetings:meeting_dialogs.participants.columns.position') },
      role: { label: t('meetings:meeting_dialogs.participants.columns.role') },
    }),
    [t],
  );
  const {
    participants,
    currentUserId,
    isLoading,
    isAdding,
    isDeleting,
    canManageParticipants,
    searchParticipants,
    addParticipant,
    removeParticipant,
    invalidateRelatedQueries,
    isRemoveDisabled,
  } = useMeetingParticipantsAdapter(meetingId, projectId, companyId, true);
  const dialogTitle = t('meetings:meeting_dialogs.participants.title');
  const effectiveBadgeText = badgeText ?? t('meetings:meeting_dialogs.participants.badge_text');
  const effectiveSearchPlaceholder =
    searchPlaceholder ?? t('meetings:meeting_dialogs.participants.search_placeholder');
  const isInitialLoading = isLoading && participants.length === 0;
  useEffect(() => {
    if (pendingDelete) {
      lastPendingDeleteRef.current = pendingDelete;
    }
  }, [pendingDelete]);
  const handleRemoveParticipant = useCallback(
    (participantId: string) => {
      const participant = participants.find((item) => item.id === participantId);
      const displayName =
        participant?.name ??
        participant?.email ??
        t('project:access.unknown_participant', { defaultValue: '—' });
      setPendingRemoveParticipantId(participantId);
      setPendingDelete({ id: participantId, displayName });
    },
    [participants, t],
  );
  const confirmRemoveParticipant = useCallback(async () => {
    if (!pendingDelete) {
      return;
    }

    const removingParticipantId = pendingDelete.id;
    setPendingDelete(null);

    try {
      const removed = await removeParticipant(removingParticipantId);
      if (removed) {
        hasParticipantsChangesRef.current = true;
      }
    } finally {
      setPendingRemoveParticipantId((currentPendingId) =>
        currentPendingId === removingParticipantId ? null : currentPendingId,
      );
    }
  }, [pendingDelete, removeParticipant]);
  const handleAddParticipant = useCallback(
    async (candidate: ParticipantSuggestion) => {
      if (!canManageParticipants) {
        toast.info(t('meeting_dialogs.participants.forbidden_add'));
        return;
      }
      const added = await addParticipant(candidate);
      if (added) {
        hasParticipantsChangesRef.current = true;
      }
    },
    [addParticipant, canManageParticipants, t],
  );
  const pendingDeleteDisplayName = useMemo(
    () =>
      pendingDelete?.displayName ??
      lastPendingDeleteRef.current?.displayName ??
      t('project:access.unknown_participant', { defaultValue: '—' }),
    [pendingDelete, t],
  );
  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      meetingParticipantsDialogOpenState.set(meetingId, next);
      onOpenChange?.(next);
      if (!next && hasParticipantsChangesRef.current) {
        hasParticipantsChangesRef.current = false;
        void invalidateRelatedQueries();
      }
    },
    [invalidateRelatedQueries, meetingId, onOpenChange],
  );
  const content = (
    <>
      <ParticipantsManager
        participants={participants}
        isLoading={isInitialLoading}
        columnsConfig={columnsConfig}
        badge={{ text: effectiveBadgeText }}
        className="gap-5"
        toolbar={{
          kind: 'visible',
          currentUserId,
          isAdding,
          searchPlaceholder: effectiveSearchPlaceholder,
          onSearch: searchParticipants,
          onAddParticipant: handleAddParticipant,
        }}
        removal={
          canManageParticipants
            ? {
                kind: 'enabled',
                onRemoveParticipant: handleRemoveParticipant,
                isRemoveDisabled,
                pendingParticipantId: pendingRemoveParticipantId,
              }
            : {
                kind: 'disabled',
              }
        }
      />
      <MeetingParticipantsDeleteConfirmDialog
        pendingDelete={pendingDelete}
        pendingDeleteDisplayName={pendingDeleteDisplayName}
        isDeleting={isDeleting}
        confirmLabel={t('project:access.confirm.yes')}
        cancelLabel={t('project:access.confirm.no')}
        title={t('project:access.confirm.title', { name: pendingDeleteDisplayName })}
        onConfirm={confirmRemoveParticipant}
        onCancel={() => {
          setPendingDelete(null);
          if (!isDeleting) {
            setPendingRemoveParticipantId(null);
          }
        }}
        onOpenChange={(isConfirmOpen) => {
          if (!isConfirmOpen) {
            setPendingDelete(null);
            if (!isDeleting) {
              setPendingRemoveParticipantId(null);
            }
          }
        }}
      />
      <DialogFooter />
    </>
  );
  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent className="border border-fill-quaternary bg-fill-primary">
          <DrawerHeader className="flex flex-row items-center justify-between px-5 py-4">
            <DrawerTitle className="font-semibold text-lg">{dialogTitle}</DrawerTitle>
            <DrawerClose asChild>
              <Button variant="ghost" size="icon" className="size-6 text-text-tertiary">
                <X className="size-5" />
              </Button>
            </DrawerClose>
          </DrawerHeader>
          <Separator className="border-fill-quaternary" />
          <div className="px-5 py-4">{content}</div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        className={cn(
          'max-w-2xl space-y-4 rounded-3xl border border-fill-quaternary bg-fill-primary px-8 py-8',
          className,
        )}
      >
        <DialogHeader>
          <DialogTitle className="font-semibold text-3xl text-text-quaternary leading-9">
            {dialogTitle}
          </DialogTitle>
        </DialogHeader>
        <Separator className="border-fill-quaternary" />
        {content}
      </DialogContent>
    </Dialog>
  );
};
