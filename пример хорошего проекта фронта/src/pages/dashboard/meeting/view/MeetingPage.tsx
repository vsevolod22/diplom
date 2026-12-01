import { useCurrentUser } from '@/features/auth';
import { AskAiWidget } from '@/features/ai-chat';
import { AskAiButton } from '@/features/ai-chat';
import type { MeetingCommentQuote } from '@/features/meetings';
import type { SelectionQuotePayload } from '@/features/meetings';
import { useIsMobile } from '@/shared/hooks';
import {
  NOTIFICATION_NAVIGATION_HIGHLIGHT_DURATION_MS,
  type NotificationNavigationHighlightScope,
  useNotificationNavigationHighlight,
} from '@/shared/utils/notification-navigation-highlight';
import { cn } from '@/shared/utils';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildMeetingRecordingPlaceholder } from './model/constants';
import { useMeetingDetails } from './model/hooks/useMeetingDetails';
import type { MeetingInsightTabValue } from './modules/MeetingInsightsTabs.types';
import { useMeetingUserRole } from '@/features/meetings';
import { MeetingCommentsArea } from './modules/MeetingCommentsArea';
import { MeetingMainContent } from './modules/MeetingMainContent';
import {
  MeetingPageForbiddenState,
  MeetingPageLoadingState,
  MeetingPageNotFoundState,
} from './ui/MeetingPageState';
import { createGetQueryKey } from '@/shared/api/query-key-utils';
import {
  getSearchParamValue,
  type MeetingPageLocationState,
  normalizeLocationTargetId,
  type SidebarCommentNavigationTarget,
  toComparableId,
} from './model/meeting-page-utils';

const MeetingPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isBelow1100 = useIsMobile(1100);
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isAskAiOpen, setIsAskAiOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [pendingQuote, setPendingQuote] = useState<SelectionQuotePayload | null>(null);
  const [highlightedQuote, setHighlightedQuote] = useState<MeetingCommentQuote | null>(null);
  const [quoteNavigationToken, setQuoteNavigationToken] = useState(0);
  const [preserveHighlightOnClose, setPreserveHighlightOnClose] = useState(false);
  const [sidebarNavigationTarget, setSidebarNavigationTarget] =
    useState<SidebarCommentNavigationTarget | null>(null);
  const [activeHighlightScopes, setActiveHighlightScopes] = useState<Set<NotificationNavigationHighlightScope>>(
    () => new Set(),
  );
  const [highlightedUpdateTab, setHighlightedUpdateTab] = useState<MeetingInsightTabValue | null>(null);
  const [highlightedUpdateTabToken, setHighlightedUpdateTabToken] = useState(0);
  const handledNavigationTargetRef = useRef<string | null>(null);
  const handleClearHighlight = useCallback(() => setHighlightedQuote(null), []);
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation('meetings');
  const { role: currentUserRole, hasElevatedAccess } = useMeetingUserRole(id);

  const recordingPlaceholder = useMemo(() => buildMeetingRecordingPlaceholder(t), [t]);
  const { meeting, rawMeeting, isLoading, isError, errorMessage } = useMeetingDetails(id);
  const meetingHighlightRequest = useNotificationNavigationHighlight({
    entityType: 'meeting',
    entityId: id ?? null,
    path: id ? `/meetings/${id}` : null,
  });
  const currentUserId = toComparableId(user?.id);
  const locationState = location.state as MeetingPageLocationState | null;
  const defaultShareOpen = Boolean(locationState?.openShare);
  const defaultParticipantsOpen = Boolean(locationState?.openParticipants);
  const fallbackCreatorAccess = Boolean(
    currentUserId && toComparableId(rawMeeting?.creator_id) === currentUserId,
  );
  const canExport = hasElevatedAccess || fallbackCreatorAccess;
  const centerBlockClassName = useMemo(
    () =>
      cn(
        'flex w-full flex-col md:gap-7.5 h-full',
        !isSidebarOpen && 'lg:px-5 lg:py-6',
        'lg:w-full lg:min-w-0 lg:justify-self-center xl:max-w-280',
        'lg:transition-[max-width] lg:duration-500 lg:ease-out',
      ),
    [isSidebarOpen],
  );

  const handleOpenSettings = useCallback(() => {
    if (!meeting?.id) return;
    setIsSettingsOpen(true);
  }, [meeting?.id]);

  useEffect(() => {
    if (!id) return;
    void queryClient.invalidateQueries({ queryKey: createGetQueryKey('/api/v1/meeting/') });
  }, [id, queryClient]);

  useEffect(() => {
    if (!meetingHighlightRequest) {
      return;
    }

    const scopes = new Set(meetingHighlightRequest.scopes);
    setActiveHighlightScopes(scopes);

    let nextHighlightedTab: MeetingInsightTabValue | null = null;
    if (scopes.has('meeting-summary')) {
      nextHighlightedTab = 'summary';
    } else if (scopes.has('meeting-transcript')) {
      nextHighlightedTab = 'transcript';
    }

    if (nextHighlightedTab) {
      setHighlightedUpdateTab(nextHighlightedTab);
      setHighlightedUpdateTabToken((current) => current + 1);
    }

    const timeoutId = window.setTimeout(() => {
      setActiveHighlightScopes(new Set());
    }, NOTIFICATION_NAVIGATION_HIGHLIGHT_DURATION_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [meetingHighlightRequest]);

  useEffect(() => {
    if (isSidebarOpen) setIsAskAiOpen(false);
  }, [isSidebarOpen]);

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const queryTargetCommentId = getSearchParamValue(searchParams, [
      'targetCommentId',
      'target_comment_id',
      'commentId',
      'comment_id',
    ]);
    const queryTargetReplyToId = getSearchParamValue(searchParams, [
      'targetReplyToId',
      'target_reply_to_id',
      'replyTo',
      'reply_to',
    ]);
    const targetCommentId = normalizeLocationTargetId(locationState?.targetCommentId) ?? queryTargetCommentId;
    const targetReplyToId = normalizeLocationTargetId(locationState?.targetReplyToId) ?? queryTargetReplyToId;
    if (!targetCommentId && !targetReplyToId) return;
    const signature = `${location.key}:${targetCommentId ?? ''}:${targetReplyToId ?? ''}`;
    if (handledNavigationTargetRef.current === signature) return;
    handledNavigationTargetRef.current = signature;
    setIsSidebarOpen(true);
    setSidebarNavigationTarget((current) => ({
      targetCommentId,
      targetReplyToId,
      requestId: (current?.requestId ?? 0) + 1,
    }));
  }, [location.key, location.search, locationState?.targetCommentId, locationState?.targetReplyToId]);

  const handleBack = useCallback(() => {
    if (locationState?.preferProjectsBackNavigation) {
      const projectRoute = meeting?.projectId ? `/projects/${meeting.projectId}` : '/projects';
      navigate(projectRoute, { replace: true });
      return;
    }

    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/meetings');
    }
  }, [locationState?.preferProjectsBackNavigation, meeting?.projectId, navigate]);

  const handleQuoteToChat = useCallback((quote: SelectionQuotePayload) => {
    setPendingQuote(quote);
    setIsSidebarOpen(true);
  }, []);

  const handleQuoteNavigate = useCallback((quote: MeetingCommentQuote) => {
    setHighlightedQuote(quote);
    setQuoteNavigationToken((prev) => prev + 1);
    setPreserveHighlightOnClose(true);
    setIsSidebarOpen(false);
  }, []);

  if (isLoading) return <MeetingPageLoadingState />;
  if (!meeting)
    return <MeetingPageNotFoundState onBack={handleBack} errorMessage={errorMessage} isError={isError} />;

  const isMeetingMember = currentUserId
    ? meeting.participants.some((participant) => participant.id === currentUserId)
    : false;
  const isMeetingCreator = Boolean(currentUserId && toComparableId(rawMeeting?.creator_id) === currentUserId);
  if (currentUserId && !isMeetingMember && !isMeetingCreator)
    return <MeetingPageForbiddenState onBack={handleBack} />;

  return (
    <div
      className={cn(
        'relative flex flex-col h-full',
        'px-5 py-6 md:px-8 md:py-12 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-6 xl:px-10',
      )}
    >
      <div id="center-block" className={centerBlockClassName}>
        <MeetingMainContent
          meeting={meeting}
          recordingPlaceholder={recordingPlaceholder}
          defaultShareOpen={defaultShareOpen}
          defaultParticipantsOpen={defaultParticipantsOpen}
          isSettingsOpen={isSettingsOpen}
          onSettingsOpenChange={setIsSettingsOpen}
          onOpenSettings={handleOpenSettings}
          onBack={handleBack}
          onQuoteToChat={handleQuoteToChat}
          highlightedQuote={highlightedQuote}
          quoteNavigationToken={quoteNavigationToken}
          onClearHighlight={handleClearHighlight}
          currentUserRole={currentUserRole}
          canExport={canExport}
          isTitleHighlighted={activeHighlightScopes.has('meeting-title')}
          isMetaHighlighted={activeHighlightScopes.has('meeting-datetime')}
          highlightedUpdateTab={highlightedUpdateTab === 'todo' ? null : highlightedUpdateTab}
          highlightedUpdateTabToken={highlightedUpdateTabToken}
          isSummaryUpdatedHighlighted={activeHighlightScopes.has('meeting-summary')}
          isTranscriptUpdatedHighlighted={activeHighlightScopes.has('meeting-transcript')}
        />
      </div>
      {!isBelow1100 && (
        <div
          aria-hidden
          className={(cn('hidden lg:block'), isSidebarOpen ? 'sm:max-w-sm lg:w-66 xl:w-[19.7rem]' : 'w-0')}
          style={{ transition: 'width 700ms ease-out' }}
        />
      )}
      {!isAskAiOpen && <AskAiButton onClick={() => setIsAskAiOpen(true)} className="z-40" />}
      <AskAiWidget
        open={isAskAiOpen}
        onClose={() => setIsAskAiOpen(false)}
        meetingId={meeting.id}
        projectId={meeting.projectId}
        tenantId={user?.company_id ?? null}
      />
      <MeetingCommentsArea
        meetingId={id}
        meetingMembers={rawMeeting?.members ?? null}
        isSidebarOpen={isSidebarOpen}
        onSidebarChange={setIsSidebarOpen}
        canDeleteOthers={currentUserRole === 'admin'}
        pendingQuote={pendingQuote}
        onPendingQuoteClear={() => setPendingQuote(null)}
        onRequestHighlight={setHighlightedQuote}
        onQuoteNavigate={handleQuoteNavigate}
        preserveHighlightOnClose={preserveHighlightOnClose}
        onResetPreserveHighlight={() => setPreserveHighlightOnClose(false)}
        navigationTargetCommentId={sidebarNavigationTarget?.targetCommentId ?? null}
        navigationTargetReplyToId={sidebarNavigationTarget?.targetReplyToId ?? null}
        navigationTargetRequestId={sidebarNavigationTarget?.requestId ?? null}
      />
    </div>
  );
};

export default MeetingPage;
