import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react-swc';
import { defineConfig } from 'vite';
import svgr from 'vite-plugin-svgr';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  envDir: false,
  // Concurrent dev and editor servers optimize different entries. Sharing their
  // cache can invalidate already loaded lazy routes with "Outdated Optimize Dep".
  cacheDir: 'node_modules/.vite-report-e2e',
  plugins: [tailwindcss(), react(), svgr(), tsconfigPaths()],
  // Only scan this app entry; unrelated fixture HTML files can break pre-bundling.
  optimizeDeps: { entries: ['index.html'] },
  server: { proxy: undefined },
});
