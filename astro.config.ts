import { defineConfig } from "astro/config";

// Static output for GitHub Pages. Every page gets a Content Security Policy in a <meta> element;
// Astro adds hashes for its own scripts and styles, and everything else is denied unless listed here.
export default defineConfig({
  site: "https://krishnapilato.github.io",
  base: "/portfolio",
  output: "static",
  trailingSlash: "ignore",
  devToolbar: { enabled: false },
  // No code blocks on the site, and Shiki's inline styles would conflict with the CSP.
  markdown: { syntaxHighlight: false },
  build: { inlineStylesheets: "never", assets: "assets" },
  // Small images stay files: inlined as data: they would need a hole in the policy below.
  // The same floor as Bootstrap 6. Older browsers are not turned away: without the story, the page is a document.
  vite: { build: { assetsInlineLimit: 0, target: ["chrome138", "edge138", "firefox147", "safari26", "ios26"] } },
  security: {
    checkOrigin: true,
    csp: {
      algorithm: "SHA-384",
      // Lets the browser compile the local physics module; eval of JavaScript stays forbidden.
      scriptDirective: { resources: ["'self'", "'wasm-unsafe-eval'"] },
      directives: [
        "default-src 'none'",
        "img-src 'self'",
        "font-src 'self'",
        // Same origin only. The page itself never fetches; Lighthouse reads robots.txt from inside the page,
        // and 'none' would fail its SEO audit. No other host can be reached.
        "connect-src 'self'",
        "manifest-src 'self'",
        "media-src 'none'",
        "object-src 'none'",
        "frame-src 'none'",
        "worker-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "upgrade-insecure-requests",
        "require-trusted-types-for 'script'",
        "trusted-types 'none'",
      ],
    },
  },
});
