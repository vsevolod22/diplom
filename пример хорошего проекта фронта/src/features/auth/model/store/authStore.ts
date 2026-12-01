import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type SessionStatus = 'bootstrapping' | 'authenticated' | 'anonymous';

interface AuthState {
  // Access token текущей сессии.
  access_token: string | null;
  // Подтверждённое состояние сессии для маршрутизации и охранных проверок.
  sessionStatus: SessionStatus;
  // Сохраняет токен и переводит статус в authenticated.
  setAccessToken: (token: string) => void;
  // Удаляет токен и переводит статус в anonymous.
  clearAccessToken: () => void;
  // Явно обновляет статус сессии без изменения остального состояния.
  setSessionStatus: (status: SessionStatus) => void;
}

/**
 * Хранит access token в localStorage и отдельно ведёт подтверждённый статус сессии.
 * Middleware-роутинг читает тот же store, но сам контракт маршрутов не зависит от способа хранения токена.
 */
export const useAuthStore = create<AuthState>()(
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
      name: 'auth-storage',
      // Persist нужен только для токена; статус сессии подтверждаем заново при инициализации.
      partialize: (state) => ({
        access_token: state.access_token,
      }),
    },
  ),
);
