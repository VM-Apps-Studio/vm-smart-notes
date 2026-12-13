import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingle = process.env.SINGLE_FILE === 'true';

export default defineConfig({
  base: './',
  plugins: isSingle ? [react(), viteSingleFile()] : [react()],
  build: {
    outDir: isSingle ? 'dist-single' : 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2500,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
  },
});
