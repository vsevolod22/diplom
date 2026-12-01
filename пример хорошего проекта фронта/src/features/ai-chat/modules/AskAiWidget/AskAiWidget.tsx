import { useAuthStore, useCurrentUser } from '@/features/auth';
import { AskAiWidgetSession } from './AskAiWidgetSession';

export interface AskAiWidgetProps {
  open: boolean;
  onClose: () => void;
  className?: string;
  title?: string;
  endpoint?: string | null;
  meetingId?: string | null;
  projectId?: string | null;
  tenantId?: string | null;
}

export const AskAiWidget = ({
  open,
  onClose,
  className,
  title,
  endpoint,
  meetingId,
  projectId,
  tenantId,
}: AskAiWidgetProps) => {
  const { user } = useCurrentUser();
  const accessToken = useAuthStore((state) => state.access_token);
  const userId = user?.id ?? null;
  const defaultTenantId = user?.company_id ?? null;
  const resolvedTenantId = tenantId ?? defaultTenantId;
  const sessionOwnerKey = [
    userId ?? 'anonymous-user',
    resolvedTenantId ?? 'anonymous-tenant',
    meetingId ?? 'meeting:none',
    projectId ?? 'project:none',
  ].join(':');

  return (
    <AskAiWidgetSession
      key={sessionOwnerKey}
      open={open}
      onClose={onClose}
      className={className}
      title={title}
      endpoint={endpoint}
      meetingId={meetingId}
      projectId={projectId}
      tenantId={resolvedTenantId}
      accessToken={accessToken}
      userId={userId}
    />
  );
};
