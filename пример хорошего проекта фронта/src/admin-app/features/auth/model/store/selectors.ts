import type { AdminAuthState } from './auth-store';

export const selectAdminAuthAccessToken = (state: AdminAuthState) => state.access_token;

export const selectAdminAuthSessionStatus = (state: AdminAuthState) => state.sessionStatus;

export const selectAdminAuthSetAccessToken = (state: AdminAuthState) => state.setAccessToken;

export const selectAdminAuthClearAccessToken = (state: AdminAuthState) => state.clearAccessToken;

export const selectAdminAuthSetSessionStatus = (state: AdminAuthState) => state.setSessionStatus;
