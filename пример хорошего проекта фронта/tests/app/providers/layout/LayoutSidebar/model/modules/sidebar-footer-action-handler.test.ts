import { createSidebarFooterActionHandler } from '@/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-action-handler';

describe('sidebar-footer-action-handler', () => {
  it('opens help center for help action', () => {
    const openHelpCenter = jest.fn();
    const openLogoutConfirm = jest.fn();

    const handleAction = createSidebarFooterActionHandler({
      openHelpCenter,
      openLogoutConfirm,
    });

    handleAction('help');

    expect(openHelpCenter).toHaveBeenCalledTimes(1);
    expect(openLogoutConfirm).not.toHaveBeenCalled();
  });

  it('opens logout confirm for logout action', () => {
    const openHelpCenter = jest.fn();
    const openLogoutConfirm = jest.fn();

    const handleAction = createSidebarFooterActionHandler({
      openHelpCenter,
      openLogoutConfirm,
    });

    handleAction('logout');

    expect(openLogoutConfirm).toHaveBeenCalledTimes(1);
    expect(openHelpCenter).not.toHaveBeenCalled();
  });
});
