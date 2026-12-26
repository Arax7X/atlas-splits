// Exported as static files, so the dashboard can be hosted on GitHub Pages.
const basePath = process.env.GITHUB_PAGES ? "/atlas-splits" : "";

export default {
  output: "export",
  basePath,
  images: { unoptimized: true },
};
