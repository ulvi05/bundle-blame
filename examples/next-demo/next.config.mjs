import { withBundleBlame } from 'bundle-blame/next';

// Stats are written only when ANALYZE=true (or BUNDLE_BLAME=true):
//   ANALYZE=true npm run build && npm run why
export default withBundleBlame({
  // The repository root has its own lockfile; keep Next from treating it as the app root.
  outputFileTracingRoot: import.meta.dirname,
});
