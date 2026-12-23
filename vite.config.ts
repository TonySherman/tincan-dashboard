import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, ".", "VITE_").VITE_API_BASE || "https://api.tincan.com";
  const csp = [
    "default-src 'none'", "script-src 'self'", "style-src 'self'",
    "img-src 'self' https://cdn.shopify.com", `connect-src ${new URL(api).origin}`,
    "base-uri 'none'", "form-action 'none'",
  ].join("; ");

  return {
    // The dev server hands out any file under its root. Keep that to src/, because the
    // repo folder can hold traffic captures with live passwords in them.
    root: "src",
    envDir: "..",
    base: "./", // relative links, so the build works from any folder on a web server
    server: { fs: { strict: true, allow: ["."] } },
    build: { outDir: "../dist", emptyOutDir: true },
    plugins: [{
      name: "csp",
      apply: "build", // the dev server needs inline styles and a websocket
      transformIndexHtml: () => [{
        tag: "meta", injectTo: "head-prepend",
        attrs: { "http-equiv": "Content-Security-Policy", content: csp },
      }],
    }],
  };
});
