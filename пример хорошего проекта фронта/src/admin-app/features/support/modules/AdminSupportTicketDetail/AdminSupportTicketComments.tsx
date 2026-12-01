import { formatAdminAppDateTime } from '../../../../shared/lib/format-date-time';
import type { AdminAppSupportTicket } from '../../model/form/schema';

interface AdminSupportTicketCommentsProps {
  ticket: AdminAppSupportTicket;
}

export const AdminSupportTicketComments = ({ ticket }: AdminSupportTicketCommentsProps) => {
  const comments = ticket.posts.filter((post) => post.kind === 'note' && post.body?.trim());

  return (
    <section className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs uppercase tracking-[0.14em] text-text-secondary">Комментарии</div>
        <div className="text-xs text-text-secondary">{comments.length} шт.</div>
      </div>

      {comments.length > 0 ? (
        <div className="mt-3 space-y-2">
          {comments.map((comment, index) => (
            <div
              key={comment.id ?? `${comment.created_at ?? 'comment'}-${index}`}
              className="rounded-lg border border-fill-quaternary/70 bg-fill-primary px-3 py-2"
            >
              <div className="text-xs text-text-secondary">{formatAdminAppDateTime(comment.created_at)}</div>
              <div className="mt-1 whitespace-pre-wrap text-sm leading-6 text-text-quaternary">
                {comment.body?.trim()}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2 text-sm text-text-secondary">Комментариев пока нет.</div>
      )}
    </section>
  );
};
