import { Card, Skeleton, TableCell, TableRow } from '@/shared/ui';
import { cn } from '@/shared/utils';

interface MeetingRowSkeletonProps {
  isEven: boolean;
  striped?: boolean;
}

/**
 * Показывает skeleton-строку desktop-таблицы встреч.
 * @param isEven Флаг чётной строки нужен для сохранения frozen-скруглений при striped layout.
 * @returns JSX плейсхолдера строки таблицы встреч.
 */
export const MeetingRowSkeleton = ({ isEven, striped = true }: MeetingRowSkeletonProps) => {
  const backgroundClass = striped ? 'bg-transparent' : undefined;
  const leftRounded = striped && isEven ? 'rounded-l-lg' : undefined;
  const rightRounded = striped && isEven ? 'rounded-r-lg' : undefined;

  return (
    <TableRow className="h-14 border-0">
      <TableCell className={cn('px-6 py-4', leftRounded, backgroundClass)}>
        <Skeleton className="h-5 w-32" />
      </TableCell>
      <TableCell className={cn('px-6 py-4', backgroundClass)}>
        <Skeleton className="h-6 w-16 rounded" />
      </TableCell>
      <TableCell className={cn('px-6 py-4', backgroundClass)}>
        <Skeleton className="h-5 w-24" />
      </TableCell>
      <TableCell className={cn('px-6 py-4', backgroundClass)}>
        <Skeleton className="h-5 w-40" />
      </TableCell>
      <TableCell className={cn('px-6 py-4', backgroundClass)}>
        <Skeleton className="h-5 w-28" />
      </TableCell>
      <TableCell className={cn('px-6 py-4', rightRounded, backgroundClass)}>
        <Skeleton className="h-5 w-5" />
      </TableCell>
    </TableRow>
  );
};

/**
 * Показывает skeleton-карточку mobile-вида списка встреч.
 * @returns JSX мобильного плейсхолдера карточки встречи.
 */
export const MeetingCardSkeleton = () => (
  <Card className="flex flex-col gap-2.5 rounded-lg bg-fill-secondary px-4 py-3.5 outline outline-1 outline-fill-quaternary outline-offset-[-1px]">
    <Skeleton className="h-6 w-32" />
    <div className="flex items-start gap-3">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-16" />
    </div>
    <Skeleton className="h-6 w-28 rounded-md" />
  </Card>
);
