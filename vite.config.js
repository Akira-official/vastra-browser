import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  root: '.',
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Pages are already route-split (Settings, Home, Passwords, Helix all emit
    // their own chunks). What is left is the React/framer-motion/lucide vendor
    // core, which the shell needs on first paint anyway. Vite's 500 kB warning
    // is calibrated for slow networks; this bundle is read from local disk
    // inside Electron, so splitting it further would add requests without
    // improving startup. Raised deliberately rather than silenced everywhere.
    chunkSizeWarningLimit: 700,
  },
});
