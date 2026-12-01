const COMMENT_SKELETON_KEYS = ['first', 'second', 'third'] as const;

export const CommentsSkeleton = () => (
  <div className="flex flex-col gap-4 px-6 py-4">
    {COMMENT_SKELETON_KEYS.map((itemKey) => (
      <div key={itemKey} className="rounded-2xl border border-fill-tertiary bg-fill-secondary px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="size-8 rounded-full bg-fill-tertiary" />
          <div className="h-4 w-24 rounded-full bg-fill-tertiary" />
        </div>
        <div className="mt-3 space-y-2">
          <div className="h-3 w-full rounded-full bg-fill-tertiary" />
          <div className="h-3 w-3/4 rounded-full bg-fill-tertiary" />
        </div>
      </div>
    ))}
  </div>
);
