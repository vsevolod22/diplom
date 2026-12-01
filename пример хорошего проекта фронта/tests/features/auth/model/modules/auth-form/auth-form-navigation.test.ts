import { AUTH_ROUTES } from '@/features/auth/model/routes/auth-routes';
import {
  createAuthRouteHandler,
  navigateToAuthRoute,
} from '@/features/auth/model/modules/auth-form/auth-form-navigation';

describe('auth-form-navigation', () => {
  it('navigates to target auth routes through a shared helper', () => {
    const navigate = jest.fn();

    navigateToAuthRoute(navigate, 'login');
    navigateToAuthRoute(navigate, 'home', { replace: true });

    expect(navigate).toHaveBeenNthCalledWith(1, AUTH_ROUTES.login, undefined);
    expect(navigate).toHaveBeenNthCalledWith(2, AUTH_ROUTES.home, { replace: true });
  });

  it('creates reusable route handlers for button/link callbacks', () => {
    const navigate = jest.fn();
    const goToRegister = createAuthRouteHandler(navigate, 'register');
    const goToVerifyCode = createAuthRouteHandler(navigate, 'verifyCode');

    goToRegister();
    goToVerifyCode();

    expect(navigate).toHaveBeenNthCalledWith(1, AUTH_ROUTES.register, undefined);
    expect(navigate).toHaveBeenNthCalledWith(2, AUTH_ROUTES.verifyCode, undefined);
  });
});
