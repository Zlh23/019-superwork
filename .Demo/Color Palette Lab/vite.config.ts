import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 9675,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
  },
});
