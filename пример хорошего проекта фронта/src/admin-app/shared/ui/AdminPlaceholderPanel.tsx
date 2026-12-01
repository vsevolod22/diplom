import type { PropsWithChildren } from 'react';
import { Card, CardContent } from '@/shared/ui';

export const AdminPlaceholderPanel = ({ children }: PropsWithChildren) => {
  return (
    <Card className="rounded-[1.5rem] border-dashed border-fill-quaternary/80 bg-fill-secondary/70 py-0">
      <CardContent className="px-6 py-6 text-sm text-text-secondary">{children}</CardContent>
    </Card>
  );
};
