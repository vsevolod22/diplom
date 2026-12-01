import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';
import {
  AUTH_SESSION_INVALIDATION_REASON,
  createAuthSessionInvalidationInput,
  shouldInvalidateSessionOnCurrentUserError,
} from '../../../../src/app/providers/Router/auth-session-contract';

const repoRoot = path.resolve(__dirname, '../../../../');
const authInitializerPath = path.resolve(repoRoot, 'src/app/providers/Router/AuthInitializer.tsx');
const companyGuardPath = path.resolve(repoRoot, 'src/app/providers/Router/CompanyGuard.tsx');

describe('TASK-015 auth session contract sync', () => {
  test('expired refresh flow in AuthInitializer delegates to shared session invalidation', () => {
    const input = createAuthSessionInvalidationInput();
    const authInitializerSource = fs.readFileSync(authInitializerPath, 'utf8');

    expect(input).toEqual({ reason: AUTH_SESSION_INVALIDATION_REASON });
    expect(input.reason).toBe('api_401');
    expect(authInitializerSource).toContain('postApiV1AuthTokenRefresh');
    expect(authInitializerSource).toContain('client: kubbPublicRequestClient');
    expect(authInitializerSource).toContain('createAuthSessionInvalidationInput');
    expect(authInitializerSource).toContain('appSessionManager.invalidateSession(createAuthSessionInvalidationInput());');
    expect(authInitializerSource).not.toContain("redirect('/auth/login')");
  });

  test('current user error in CompanyGuard maps to unified session invalidation flow', () => {
    const companyGuardSource = fs.readFileSync(companyGuardPath, 'utf8');

    expect(shouldInvalidateSessionOnCurrentUserError({ status: 401 })).toBe(true);
    expect(shouldInvalidateSessionOnCurrentUserError({ response: { status: 401 } })).toBe(true);
    expect(shouldInvalidateSessionOnCurrentUserError({ status: 500 })).toBe(false);
    expect(shouldInvalidateSessionOnCurrentUserError(new Error('Network down'))).toBe(false);
    expect(companyGuardSource).toContain('shouldInvalidateSessionOnCurrentUserError(error)');
    expect(companyGuardSource).toContain('appSessionManager.invalidateSession(createAuthSessionInvalidationInput());');
  });

  test('AuthInitializer and CompanyGuard do not keep competing redirect branches', () => {
    const authInitializerSource = fs.readFileSync(authInitializerPath, 'utf8');
    const companyGuardSource = fs.readFileSync(companyGuardPath, 'utf8');

    expect(authInitializerSource).toContain('createAuthSessionInvalidationInput');
    expect(companyGuardSource).toContain('createAuthSessionInvalidationInput');
    expect(companyGuardSource).not.toContain('<Navigate');
    expect(companyGuardSource).not.toContain('to="/auth/login" replace');
  });
});
