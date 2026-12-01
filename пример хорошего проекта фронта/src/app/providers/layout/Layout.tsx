import { Loader, SidebarInset, SidebarProvider } from '@/shared/ui';
import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { MeetingAutorecordController } from '@/features/meetings';
import { LayoutHeader } from './LayoutHeader/LayoutHeader';
import { LayoutSidebar } from './LayoutSidebar/LayoutSidebar';

/**
 * Собирает основной layout dashboard с sidebar, header и вложенными маршрутами.
 * Возвращает оболочку страницы с `Outlet` для контента текущего раздела.
 */
export const HomeLayout = () => {
  return (
    <Suspense fallback={<Loader type="page" />}>
      <SidebarProvider defaultOpen={true}>
        <LayoutSidebar />
        <SidebarInset className="flex flex-col bg-background">
          <LayoutHeader className="sticky top-0 z-40" />
          <MeetingAutorecordController />
          <main className="flex-1">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </Suspense>
  );
};
