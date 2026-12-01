import { createRoot } from 'react-dom/client';
import { configureApiAuth } from '@/shared/api/request-client';
import { AdminApp } from './app/AdminApp';
import { adminSessionManager, useAdminAuthStore } from './features/auth';
import './app/styles/index.css';
import '@/shared/config/i18n/i18n';

configureApiAuth({
  getAccessToken: () => useAdminAuthStore.getState().access_token,
  onUnauthorized: () => {
    void adminSessionManager.invalidateSession({ reason: 'api_401' });
  },
});

createRoot(document.getElementById('root')!).render(<AdminApp />);
