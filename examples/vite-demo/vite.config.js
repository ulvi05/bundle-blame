import { defineConfig } from 'vite';
import { bundleWhy } from '@ulvidev/bundle-why/plugin';

// Every build writes bundle-why.json next to this file; then run `npm run why`.
export default defineConfig({
  plugins: [bundleWhy()],
});
