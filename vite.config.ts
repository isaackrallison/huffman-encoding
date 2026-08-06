import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` keeps every emitted asset reference relative. Footron serves an
// experience's static directory at its own origin root, but relative paths also
// survive being served under a path prefix — which is what lets `npm run dev`,
// `npm run preview` and the wall all serve the identical tree.
export default defineConfig(() => ({
  base: './',
  plugins: [react()],
}));
