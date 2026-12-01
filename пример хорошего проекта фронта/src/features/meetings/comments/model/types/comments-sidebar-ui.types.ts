import type { RefObject } from 'react';

import type {
  MeetingMentionCandidate,
  MeetingMentionDirectory,
} from '@/features/meetings/mentions';

import type {
  AddCommentInput,
  ConfirmDeleteHandler,
  DeleteCommentInput,
  EditCommentInput,
  MeetingComment,
  MeetingCommentQuote,
} from './chat.types';
import type { UseMeetingChatResult } from '../hooks/use-meeting-chat';

export interface CommentReplyInput extends AddCommentInput {
  parentId: string;
}

export interface CommentActionsProps {
  onEdit?: () => void;
  onDelete?: () => void;
}

export type CommentInputSizeVariant = 'default' | 'compact';

export interface CommentInputSubmitValue {
  text: string;
  mentions: string[];
}

export interface CommentInputProps {
  value: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  onChange: (value: string) => void;
  onSubmit: (input: CommentInputSubmitValue) => Promise<void> | void;
  sizeVariant?: CommentInputSizeVariant;
  submitLabel?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  isSubmitting?: boolean;
  mentionCandidates?: MeetingMentionCandidate[];
  mentionDirectory?: MeetingMentionDirectory;
  initialMentionIds?: string[];
}

export type QuotePreviewVariant = 'message' | 'input';

export interface QuotePreviewProps {
  text: string;
  className?: string;
  variant?: QuotePreviewVariant;
  onClick?: () => void;
}

export interface CommentItemProps {
  comment: MeetingComment;
  currentUserId?: string | null;
  canDeleteOthers?: boolean;
  onReply: (input: CommentReplyInput) => Promise<void>;
  onEdit: (input: EditCommentInput) => Promise<void>;
  onDelete: (input: DeleteCommentInput) => Promise<void>;
  onQuoteHover?: (quote: MeetingCommentQuote | null) => void;
  onQuoteClick?: (quote: MeetingCommentQuote) => void;
  depth?: number;
  parentAuthorLabel?: string | null;
  onConfirmDelete: ConfirmDeleteHandler;
  isHighlighted?: boolean;
  onElementChange?: (commentId: string, element: HTMLLIElement | null) => void;
  onHighlightedCommentDismiss?: (commentId: string) => void;
  mentionCandidates?: MeetingMentionCandidate[];
  mentionDirectory?: MeetingMentionDirectory;
}

export interface CommentsThreadProps {
  isLoading: boolean;
  comments: MeetingComment[];
  currentUserId?: string | null;
  canDeleteOthers?: boolean;
  onReply: (input: CommentReplyInput) => Promise<void>;
  onEdit: (input: EditCommentInput) => Promise<void>;
  onDelete: (input: DeleteCommentInput) => Promise<void>;
  onQuoteHover?: (quote: MeetingCommentQuote | null) => void;
  onQuoteClick?: (quote: MeetingCommentQuote) => void;
  onConfirmDelete: ConfirmDeleteHandler;
  highlightedCommentId?: string | null;
  onCommentElementChange?: (commentId: string, element: HTMLLIElement | null) => void;
  onHighlightedCommentDismiss?: (commentId: string) => void;
  mentionCandidates?: MeetingMentionCandidate[];
  mentionDirectory?: MeetingMentionDirectory;
}

export interface CommentsSidebarProps {
  open: boolean;
  onClose: () => void;
  className?: string;
  chat: UseMeetingChatResult;
  currentUserId?: string | null;
  canDeleteOthers?: boolean;
  pendingQuote?: MeetingCommentQuote | null;
  onPendingQuoteClear?: () => void;
  onRequestHighlight?: (quote: MeetingCommentQuote | null) => void;
  onQuoteNavigate?: (quote: MeetingCommentQuote) => void;
  onConfirmDelete?: ConfirmDeleteHandler;
  targetCommentId?: string | null;
  targetReplyToId?: string | null;
  targetRequestId?: number | null;
  mentionCandidates?: MeetingMentionCandidate[];
  mentionDirectory?: MeetingMentionDirectory;
}

export interface CommentsSidebarConfirmState {
  open: boolean;
  message: string;
}

export interface CommentsSidebarStatusViewModel {
  isConnecting: boolean;
  errorMessage: string | null;
  onRetry: () => void;
}

export interface CommentsSidebarComposerViewModel {
  pendingQuote?: MeetingCommentQuote | null;
  onPendingQuoteClear?: () => void;
  onRequestHighlight?: (quote: MeetingCommentQuote | null) => void;
  onSubmit: (input: CommentInputSubmitValue) => Promise<void>;
  mentionCandidates?: MeetingMentionCandidate[];
  mentionDirectory?: MeetingMentionDirectory;
}

export interface UseCommentsSidebarControllerParams {
  open: boolean;
  chat: UseMeetingChatResult;
  pendingQuote?: MeetingCommentQuote | null;
  onRequestHighlight?: (quote: MeetingCommentQuote | null) => void;
  onQuoteNavigate?: (quote: MeetingCommentQuote) => void;
  onConfirmDelete?: ConfirmDeleteHandler;
  targetCommentId?: string | null;
  targetReplyToId?: string | null;
  targetRequestId?: number | null;
}

export interface UseCommentsSidebarControllerResult {
  comments: UseMeetingChatResult['comments'];
  status: UseMeetingChatResult['status'];
  errorMessage: string | null;
  isInitialLoading: boolean;
  refresh: () => void;
  isConnecting: boolean;
  highlightedCommentId: string | null;
  confirmState: CommentsSidebarConfirmState;
  commentsContainerRef: RefObject<HTMLDivElement | null>;
  confirmDelete: ConfirmDeleteHandler;
  handleCommentElementChange: (commentId: string, element: HTMLLIElement | null) => void;
  handleHighlightedCommentDismiss: (commentId: string) => void;
  handleAddComment: (input: CommentInputSubmitValue) => Promise<void>;
  handleReply: (input: CommentReplyInput) => Promise<void>;
  handleEdit: (input: EditCommentInput) => Promise<void>;
  handleDelete: (input: DeleteCommentInput) => Promise<void>;
  handleQuoteHover: (quote: MeetingCommentQuote | null) => void;
  handleQuoteNavigate: (quote: MeetingCommentQuote) => void;
  handleConfirmDialogConfirm: () => void;
  handleConfirmDialogCancel: () => void;
}
