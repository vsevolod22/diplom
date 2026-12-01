import path from 'node:path';
import svgrPlugin from 'vite-plugin-svgr';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svgrPlugin(), tsconfigPaths()],
  resolve: {
    alias: {
      '@/app': path.resolve(__dirname, './src/app'),
      '@/pages': path.resolve(__dirname, './src/pages'),
      '@/features': path.resolve(__dirname, './src/features'),
      '@/assets': path.resolve(__dirname, './src/shared/assets'),
      '@/shared': path.resolve(__dirname, './src/shared'),
      '@/hooks': path.resolve(__dirname, './src/shared/hooks'),
      '@/ui': path.resolve(__dirname, './src/shared/ui'),
    },
  },
  test: {
    globals: true,
    restoreMocks: true,
    clearMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['tests-vite/**/*.{test,spec}.{ts,tsx}', 'src/**/*.{test,spec}.{ts,tsx}'],
          exclude: ['tests/**', 'tests-vite/ui/**'],
          environment: 'node',
          setupFiles: ['./tests-vite/setup/vitest.node.setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          include: ['tests-vite/ui/**/*.{test,spec}.{ts,tsx}'],
          exclude: ['tests/**'],
          environment: 'jsdom',
          setupFiles: ['./tests-vite/ui/setup/vitest.ui.setup.ts'],
          environmentOptions: {
            jsdom: {
              url: 'http://localhost/',
            },
          },
        },
      },
    ],
  },
});
