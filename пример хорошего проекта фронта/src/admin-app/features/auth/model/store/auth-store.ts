import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AdminSessionStatus = 'bootstrapping' | 'authenticated' | 'anonymous';

export interface AdminAuthState {
  access_token: string | null;
  sessionStatus: AdminSessionStatus;
  setAccessToken: (token: string) => void;
  clearAccessToken: () => void;
  setSessionStatus: (status: AdminSessionStatus) => void;
}

/**
 * Хранит access token standalone админки в localStorage.
 * Статус сессии подтверждается на bootstrap отдельно от persisted токена.
 */
export const useAdminAuthStore = create<AdminAuthState>()(
  persist(
    (set) => ({
      access_token: null,
      sessionStatus: 'bootstrapping',
      setAccessToken: (token) => {
        set({ access_token: token, sessionStatus: 'authenticated' });
      },
      clearAccessToken: () => {
        set({ access_token: null, sessionStatus: 'anonymous' });
      },
      setSessionStatus: (status) => {
        set((state) => ({
          sessionStatus: status,
          access_token: status === 'anonymous' ? null : state.access_token,
        }));
      },
    }),
    {
      name: 'admin-auth-storage',
      partialize: (state) => ({
        access_token: state.access_token,
      }),
    },
  ),
);
