import { defineConfig } from 'vite';
import { bundleBlame } from 'bundle-blame/plugin';

// Every build writes bundle-blame.json next to this file; then run `npm run why`.
export default defineConfig({
  plugins: [bundleBlame()],
});
