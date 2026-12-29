import type { NextConfig } from "next";
import { env } from "./lib/env.ts"; // With its ending: Hostinger's old Linux leaves this file to Node.js, which needs it.

/** Google's map needs scripts, pictures and data of its own. They stay forbidden on a website without its key. */
const hasGoogleMap = !!process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
const google = (sources: string) => (hasGoogleMap ? ` ${sources}` : "");

/**
 * What a page may load, and from where. Inline scripts stay allowed: pages are built ahead of time, so they
 * cannot carry a new secret for each visit, and Next.js puts its data in inline scripts.
 */
const contentSecurityPolicy = Object.entries({
  "default-src": "'self'",
  "script-src": `'self' 'unsafe-inline' https://*.razorpay.com${google("https://maps.googleapis.com https://maps.gstatic.com 'wasm-unsafe-eval' blob:")}${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src": `'self' 'unsafe-inline'${google("https://fonts.googleapis.com")}`,
  "font-src": `'self' data:${google("https://fonts.gstatic.com")}`,
  "worker-src": `'self'${google("blob:")}`,
  "img-src": `'self' data: blob: https://res.cloudinary.com https://maps.geoapify.com https://*.razorpay.com${google("https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com")}`,
  "connect-src": `'self' https://api.cloudinary.com https://api.geoapify.com https://*.razorpay.com${google("https://*.googleapis.com https://*.gstatic.com https://*.google.com data: blob:")}`,
  "frame-src": "https://*.razorpay.com",
  "form-action": "'self' https://*.razorpay.com",
  "object-src": "'none'",
  "base-uri": "'self'",
  "frame-ancestors": "'none'",
})
  .map(([directive, sources]) => `${directive} ${sources}`)
  .join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Longer than lib/api.ts waits for an API that is just restarting.
  staticPageGenerationTimeout: 180,
  // Shared hosting shows all of the machine's processors but allows few processes.
  experimental: { cpus: 2 },
  cacheLife: {
    // Owner-managed content: refreshed in the background about once a minute, and
    // still served for a week if the API is down.
    content: { stale: 300, revalidate: 60, expire: 604800 },
  },
  // With the account named, nobody else can have their photographs resized at our expense.
  images: { remotePatterns: [new URL(`https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME ?? "*"}/**`)] },
  // Pages such as catering/[slug] get files without brackets in their names: browsers got 404 for those on Hostinger.
  webpack(config, { dev, isServer }) {
    if (!dev && !isServer) {
      const { filename } = config.output;
      config.output.filename = (file: { chunk?: { name?: string } }) => filename.replace("[name]", file.chunk?.name?.replace(/[[\]]/g, "_") ?? "[name]");
    }
    return config;
  },
  // One address for everyone: sign-in with Google starts and ends on the same one. A site at www.x also answers at x.
  redirects() {
    // Set menus are fixed now. Links to where they could be changed lead to the menu.
    const old = { source: "/catering/:slug/customise", destination: "/catering/:slug", permanent: false };
    const site = new URL(env.NEXT_PUBLIC_SITE_URL);
    if (!site.hostname.startsWith("www.")) return [old];
    const bare = site.hostname.slice(4).replaceAll(".", "\\.");
    return [old, { source: "/:path*", has: [{ type: "host", value: bare }], destination: `${site.origin}/:path*`, permanent: false }];
  },
  // Browsers reach the API through this site's own origin, so session cookies are
  // first-party on every deployment, previews included.
  rewrites() {
    return [{ source: "/api/:path*", destination: `${env.API_URL}/api/:path*` }];
  },
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // Geolocation stays available: delivery eligibility may ask for it.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
