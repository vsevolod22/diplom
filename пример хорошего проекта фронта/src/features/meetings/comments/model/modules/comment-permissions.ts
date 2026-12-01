const isElevatedCommentModeratorRole = (role: string | null | undefined): boolean =>
  role === 'admin' || role === 'super_admin';

interface ResolveCanDeleteMeetingCommentsParams {
  canDeleteOthers?: boolean;
  currentUserRole?: string | null;
}

export const resolveCanDeleteMeetingComments = ({
  canDeleteOthers = false,
  currentUserRole,
}: ResolveCanDeleteMeetingCommentsParams): boolean =>
  canDeleteOthers || isElevatedCommentModeratorRole(currentUserRole);
