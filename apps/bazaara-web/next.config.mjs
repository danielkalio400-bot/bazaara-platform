// The local release runner builds an isolated static website artifact.
const release = process.env.BAZAARA_WEBSITE_EXPORT;
if (release && !/^\.release-[a-f0-9-]{36}$/.test(release)) {
  throw new Error("Invalid website release directory");
}

export default release ? { output: "export", distDir: release, assetPrefix: "/v1/preview-assets/"+release.slice(9) } : {};
