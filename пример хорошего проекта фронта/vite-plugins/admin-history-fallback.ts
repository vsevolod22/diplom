import type { Connect } from 'vite';

const shouldRewriteToAdminHtml = (url: string): boolean => {
  const pathname = url.split('?')[0] ?? url;

  if (pathname === '/admin' || pathname === '/admin/') {
    return true;
  }

  return pathname.startsWith('/admin/') && !pathname.slice('/admin/'.length).includes('.');
};

export const adminHistoryFallbackPlugin = () => ({
  name: 'admin-history-fallback',
  configureServer(server: { middlewares: Connect.Server }) {
    server.middlewares.use((req, _res, next) => {
      const requestUrl = req.url ?? '/';

      if (shouldRewriteToAdminHtml(requestUrl)) {
        req.url = '/admin.html';
      }

      next();
    });
  },
  configurePreviewServer(server: { middlewares: Connect.Server }) {
    server.middlewares.use((req, _res, next) => {
      const requestUrl = req.url ?? '/';

      if (shouldRewriteToAdminHtml(requestUrl)) {
        req.url = '/admin.html';
      }

      next();
    });
  },
});
