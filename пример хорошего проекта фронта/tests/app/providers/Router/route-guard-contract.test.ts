import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';
import {
  selectHasAccessToken,
  shouldRedirectFromAuthRoute,
  shouldRedirectFromProtectedRoute,
} from '../../../../src/app/providers/Router/route-guard-contract';

const repoRoot = path.resolve(__dirname, '../../../../');
const authRoutePath = path.resolve(repoRoot, 'src/app/providers/Router/AuthRoute.tsx');
const protectedRoutePath = path.resolve(repoRoot, 'src/app/providers/Router/ProtectedRoute.tsx');
const routerProviderPath = path.resolve(repoRoot, 'src/app/providers/Router/RouterProvider.tsx');

describe('TASK-014 route-guard session contract', () => {
  test('redirects to /auth/login for protected route when access token is missing', () => {
    const hasAccessToken = selectHasAccessToken({ access_token: null });

    expect(hasAccessToken).toBe(false);
    expect(shouldRedirectFromProtectedRoute(hasAccessToken)).toBe(true);
  });

  test('allows protected route when access token exists after auth initialization', () => {
    const hasAccessToken = selectHasAccessToken({ access_token: 'valid-access-token' });
    const routerProviderSource = fs.readFileSync(routerProviderPath, 'utf8');

    expect(hasAccessToken).toBe(true);
    expect(shouldRedirectFromProtectedRoute(hasAccessToken)).toBe(false);
    expect(routerProviderSource).toContain("import { useAuthInitialization } from './AuthInitializer';");
    expect(routerProviderSource).toContain('const isAuthInitialized = useAuthInitialization();');
    expect(routerProviderSource).toContain('return <InitializedRouterProvider />;');
  });

  test('redirects authenticated users away from /auth routes', () => {
    const hasAccessToken = selectHasAccessToken({ access_token: 'valid-access-token' });

    expect(shouldRedirectFromAuthRoute(hasAccessToken)).toBe(true);
  });

  test('auth and protected guards use the same route-guard contract source', () => {
    const authRouteSource = fs.readFileSync(authRoutePath, 'utf8');
    const protectedRouteSource = fs.readFileSync(protectedRoutePath, 'utf8');

    expect(authRouteSource).toContain("from './route-guard-contract'");
    expect(protectedRouteSource).toContain("from './route-guard-contract'");
    expect(authRouteSource).toContain('selectHasAccessToken');
    expect(protectedRouteSource).toContain('selectHasAccessToken');
    expect(authRouteSource).not.toContain('isAuthenticated()');
    expect(protectedRouteSource).not.toContain('isAuthenticated()');
    expect(authRouteSource).toContain('to="/" replace');
    expect(protectedRouteSource).toContain('to="/auth/login" replace');
  });
});
