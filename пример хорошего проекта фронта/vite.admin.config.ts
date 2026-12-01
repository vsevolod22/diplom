import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react-swc';
import { defineConfig } from 'vite';
import svgrPlugin from 'vite-plugin-svgr';
import tsconfigPaths from 'vite-tsconfig-paths';
import { adminHistoryFallbackPlugin } from './vite-plugins/admin-history-fallback';

export default defineConfig({
  plugins: [
    tailwindcss(),
    react({
      tsDecorators: true,
    }),
    svgrPlugin(),
    tsconfigPaths(),
    adminHistoryFallbackPlugin(),
  ],
  build: {
    outDir: 'dist-admin',
    emptyOutDir: false,
    rollupOptions: {
      input: {
        admin: 'admin.html',
      },
    },
    sourcemap: true,
  },
  server: {
    host: true,
    port: 7002,
    cors: true,
    open: '/admin',
    strictPort: false,
  },
  preview: {
    host: true,
    port: 7002,
    open: '/admin',
    strictPort: false,
  },
  resolve: {
    dedupe: ['zod'],
  },
});
