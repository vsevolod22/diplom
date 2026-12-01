export type MeetingCommentQuoteSourceTab = 'summary' | 'todo' | 'transcript';

export interface MeetingCommentQuoteSource {
  tab: MeetingCommentQuoteSourceTab;
  blockId?: string | null;
}

export interface MeetingCommentQuote {
  text: string;
  source?: MeetingCommentQuoteSource;
}

export interface CommentDTO {
  id: string;
  meeting_id?: string | null;
  text?: string | null;
  mentions?: string[] | null;
  quote_text?: string | null;
  quote_source_tab?: MeetingCommentQuoteSourceTab | null;
  quote_source_block_id?: string | null;
  user_id?: string | null;
  parent_id?: string | null;
  image_url?: string | null;
  full_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  role?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  is_delete?: boolean | null;
  children?: CommentDTO[] | null;
}

export interface CommentAddDTO {
  id: string;
  meeting_id: string;
  text: string;
  mentions?: string[] | null;
  quote_text?: string | null;
  quote_source_tab?: MeetingCommentQuoteSourceTab | null;
  quote_source_block_id?: string | null;
  parent_id?: string | null;
}

export type ConfirmDeleteHandler = (input: { message: string }) => Promise<boolean> | boolean;

export interface CommentEditDTO {
  id: string;
  text: string;
  mentions?: string[] | null;
  quote_text?: string | null;
  quote_source_tab?: MeetingCommentQuoteSourceTab | null;
  quote_source_block_id?: string | null;
}

export interface CommentDeleteDTO {
  id: string;
}

export interface MeetingCommentAuthor {
  id: string | null;
  fullName: string | null;
  email: string | null;
  role: string | null;
  avatarUrl: string | null;
}

export interface MeetingCommentMeta {
  isOptimistic?: boolean;
  isPending?: boolean;
  isFailed?: boolean;
}

export interface MeetingComment {
  id: string;
  meetingId: string | null;
  parentId: string | null;
  text: string;
  mentions: string[];
  quote?: MeetingCommentQuote;
  author: MeetingCommentAuthor;
  createdAt: string | null;
  updatedAt: string | null;
  isDeleted: boolean;
  children: MeetingComment[];
  meta?: MeetingCommentMeta;
}

export type MeetingCommentTree = MeetingComment[];

export enum ChatAction {
  ChatTreeGet = 'chat_tree_get',
  CommentAdd = 'comment_add',
  CommentEdit = 'comment_edit',
  CommentDelete = 'comment_delete',
}

export enum ChatEvent {
  ChatTree = 'chat_tree',
  CommentAdded = 'comment_added',
  CommentEdited = 'comment_edited',
  CommentDeleted = 'comment_deleted',
}

export type ChatErrorEvent = 'error' | `error_${string}`;

export type ChatSocketEvent = ChatEvent | ChatErrorEvent | string;

export interface SocketOutgoingMessage<
  TAction extends ChatAction = ChatAction,
  TPayload = Record<string, unknown>,
> {
  action: TAction;
  payload?: TPayload;
}

export interface SocketIncomingMessage<TEvent extends ChatSocketEvent = ChatSocketEvent, TPayload = unknown> {
  event: TEvent;
  payload: TPayload;
}

export interface SocketErrorPayload {
  code?: string;
  message?: string;
  details?: unknown;
}

export type ChatConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'closed';

export interface MeetingChatCurrentUser {
  id?: string | null;
  full_name?: string | null;
  email?: string | null;
  role?: string | null;
  image_url?: string | null;
}

export interface AddCommentInput {
  text: string;
  mentions: string[];
  quote?: MeetingCommentQuote | null;
  parentId?: string | null;
}

export interface EditCommentInput {
  id: string;
  text: string;
  mentions: string[];
}

export interface DeleteCommentInput {
  id: string;
}
