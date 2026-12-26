import { mergeConfig } from 'vite';
import report from './report-task-39.vite.config';

// Vite discovers these worker imports on the first PDF export. Optimizing them
// at startup prevents a full-page reload in other Playwright workers.
export default mergeConfig(report, {
  cacheDir: 'node_modules/.vite-browser-regression',
  optimizeDeps: { include: ['pdfmake/build/pdfmake', 'pdfmake/build/vfs_fonts'] },
});
