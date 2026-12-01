import { SidebarInset, SidebarProvider } from '@/shared/ui/Sidebar/Sidebar';
import { Outlet } from 'react-router-dom';
import { adminSessionManager } from '../../features/auth';
import { AdminSidebar } from './AdminSidebar';

export const AdminAppShell = () => {
  return (
    <SidebarProvider defaultOpen={true}>
      <AdminSidebar
        onLogoutConfirm={() => {
          void adminSessionManager.logout();
        }}
      />
      <SidebarInset className="flex min-h-screen flex-col bg-background">
        <main className="flex-1">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
};
