import { useContext, useLayoutEffect, useState, type MouseEvent } from 'react';
import type { scanSession } from '@/shared/api/auth/scanSession';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { UnsavedPreference } from '@/shared/ui/feedback/unsavedPreference';
import { useAccountAnchor } from './DemoAuthAccountAnchor';
import type { AccountDrafts } from './useAccountDrafts';
import type { PendingAccountAction } from './useAuthOperation';

type Options = {
  account: boolean;
  hash: string;
  identity: ReturnType<typeof scanSession>;
  confirmedOwner: string | null;
  pendingAction: PendingAccountAction;
};

export function useAccountReports(
  reports: AccountDrafts['reports'],
  { account, hash, identity, confirmedOwner, pendingAction }: Options,
) {
  const { preferences, setPreferences } = reports;
  const guardClick = useClickGuard();
  const registerReportGuard = useContext(UnsavedPreference);
  const [reportEditGeneration, setReportEditGeneration] = useState<number | null>(null);
  const [revokingGeneration, setRevokingGeneration] = useState<number | null>(null);
  const open = preferences.owner === identity.subject && preferences.open;
  const loggingOut = pendingAction === 'logout';

  // Keep the leave dialog available even while /me temporarily hides the panels.
  const guardLeave =
    account &&
    !loggingOut &&
    Boolean(identity.subject) &&
    (reportEditGeneration === identity.generation || revokingGeneration === identity.generation);
  useLayoutEffect(() => {
    if (guardLeave) {
      return registerReportGuard?.();
    }
  }, [guardLeave, registerReportGuard]);
  const onAnchorReady = useAccountAnchor({
    account,
    hash,
    confirmedOwner,
    preferencesOpen: open,
    setPreferencesSection: setPreferences,
  });

  function toggle(event: MouseEvent<HTMLElement>) {
    event.preventDefault();

    if (!confirmedOwner || loggingOut) {
      return;
    }

    setPreferences((previous) => ({
      owner: confirmedOwner,
      open: previous.owner !== confirmedOwner || !previous.open,
    }));
  }

  return {
    open,
    toggle,
    guardClick,
    preferences: {
      suspension: reports.suspension,
      canSuspend: reports.canSuspend,
      submittedEdit: reports.submittedEdit,
      onLeaveRiskChange: setReportEditGeneration,
      onExpand: () => setPreferences({ owner: confirmedOwner, open: true }),
      onAnchorReady,
    },
    chat: {
      pendingRevocation: reports.pendingRevocation,
      onLeaveRiskChange: setRevokingGeneration,
    },
  };
}
