import { runSidebarFooterAction } from '@/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-actions';

describe('sidebar-footer-actions', () => {
  it('routes logout action to logout handler', () => {
    const onHelp = jest.fn();
    const onLogout = jest.fn();

    runSidebarFooterAction('logout', { onHelp, onLogout });

    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(onHelp).not.toHaveBeenCalled();
  });

  it('routes help action to help handler', () => {
    const onHelp = jest.fn();
    const onLogout = jest.fn();

    runSidebarFooterAction('help', { onHelp, onLogout });

    expect(onHelp).toHaveBeenCalledTimes(1);
    expect(onLogout).not.toHaveBeenCalled();
  });
});
