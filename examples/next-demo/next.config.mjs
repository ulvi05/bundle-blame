import { withBundleWhy } from '@ulvidev/bundle-why/next';

// Stats are written only when ANALYZE=true (or BUNDLE_WHY=true):
//   ANALYZE=true npm run build && npm run why
export default withBundleWhy({
  // The repository root has its own lockfile; keep Next from treating it as the app root.
  outputFileTracingRoot: import.meta.dirname,
});
