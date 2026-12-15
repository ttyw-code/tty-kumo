import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import inspect from 'vite-plugin-inspect';
import path from 'path';

export default defineConfig(({ command }) => ({
  root: path.resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [react(), ...(command === 'serve' ? [inspect()] : [])],
  server: {
    host: '127.0.0.1',
    port: 5175,
    hmr: {
      host: 'localhost',
    },
    watch: {
      usePolling: true,
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: path.resolve(__dirname, 'out/renderer'),
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/renderer/index.html'),
      output: {
        entryFileNames: 'assets/[name].js',
      }
    }
  },
}));
