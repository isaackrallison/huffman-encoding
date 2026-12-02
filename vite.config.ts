import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` keeps every emitted asset reference relative. Footron serves an
// experience's static directory at its own origin root, but relative paths also
// survive being served under a path prefix — which is what lets `npm run dev`,
// `npm run preview` and the wall all serve the identical tree.
export default defineConfig(() => ({
  base: './',
  plugins: [react()],
  build: {
    // The wall runs footron-web-shell — an Electron 14 AppImage last committed
    // in 2021, which is Chromium 93. Vite's default target is several years
    // newer than that, and the failure mode is not a warning: syntax the shell
    // can't parse takes the whole page, not just the feature that used it.
    //
    // Nothing here has needed downlevelling so far, which is exactly why it is
    // worth pinning — the day a dependency ships something newer, this turns a
    // blank exhibit on the wall into a difference in the local build output.
    // Paired with scripts/test-wall-compat.ts, which covers the runtime APIs a
    // syntax target can say nothing about.
    target: 'chrome93',
  },
}));
