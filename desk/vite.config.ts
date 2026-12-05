import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

// Static build with relative paths: dist/ can be served from GitHub Pages or any folder.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5180, host: true },
  preview: { port: 5181, host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
