/** Allow isolated local verification without sharing a running app's build output. */
const nextConfig = {distDir: process.env.BAZAARA_NEXT_DIST_DIR || '.next'};
export default nextConfig;
