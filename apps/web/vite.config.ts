// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

/**
 * Deployed API origin (e.g. https://oohrena-api.onrender.com), read at BUILD time.
 * When set, the web host forwards /api/* to it, so the browser talks to one origin and the
 * HttpOnly session cookie is first-party (vercel.app and onrender.com are different sites;
 * a SameSite=Lax cookie would not be sent cross-site). On Vercel this is the first rule in the route list, so calls go from
 * Vercel's edge straight to the API. Nitro's own rule for it stands below the "/**" headers, where Vercel never reaches it:
 * every call ran through a function in the USA, slower and with a limit of 4.5 MB per upload (`npm run check:vercel`).
 */
const apiOrigin = process.env["API_PROXY_ORIGIN"]?.trim().replace(/\/$/, "");
// Both mistakes used to build fine and deploy a site on which nobody can sign in.
if (apiOrigin && !/^https?:\/\/[^/\s]+$/.test(apiOrigin))
  throw new Error(
    `API_PROXY_ORIGIN must be only the API's address, like https://oohrena-api.onrender.com (now: ${apiOrigin})`,
  );
if (process.env["VERCEL_ENV"] === "production" && !apiOrigin && !process.env["VITE_API_URL"])
  throw new Error(
    "API_PROXY_ORIGIN is not set. Vercel → Settings → Environment Variables: the API's address, like https://oohrena-api.onrender.com, then redeploy.",
  );

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  nitro: {
    // @ts-expect-error vercel and routeRules are passed through to nitro; the wrapper's type omits them.
    vercel: {
      config: {
        version: 3,
        routes: apiOrigin ? [{ src: "/api/(.*)", dest: `${apiOrigin}/api/$1` }] : [],
      },
    },
    routeRules: {
      ...(apiOrigin ? { "/api/**": { proxy: `${apiOrigin}/api/**` } } : {}),
      "/**": {
        headers: {
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://unpkg.com; connect-src 'self' https://* ws: wss:; frame-ancestors 'none';",
          "X-Frame-Options": "DENY",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Permissions-Policy": "camera=(self), geolocation=(self), microphone=()",
          "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
        },
      },
    },
  },
  vite: {
    // The web build's own commit (Vercel sets VERCEL_GIT_COMMIT_SHA at build time); shown on Admin → System.
    define: {
      __WEB_COMMIT__: JSON.stringify(
        (process.env["VERCEL_GIT_COMMIT_SHA"] ?? process.env["GIT_COMMIT"] ?? "").slice(0, 7),
      ),
    },
    server: {
      // Local dev: forward API calls to the Express server so the session cookie stays same-origin.
      proxy: {
        "/api": {
          target: process.env["API_PROXY_TARGET"] ?? "http://localhost:4000",
          changeOrigin: false,
        },
      },
    },
  },
});
