import type { NextConfig } from "next";
import { env } from "./lib/env";

/**
 * What a page may load, and from where. Inline scripts stay allowed: pages are built ahead of time, so they
 * cannot carry a new secret for each visit, and Next.js puts its data in inline scripts.
 */
const contentSecurityPolicy = Object.entries({
  "default-src": "'self'",
  "script-src": `'self' 'unsafe-inline' https://*.razorpay.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src": "'self' 'unsafe-inline'",
  "img-src": "'self' data: blob: https://res.cloudinary.com https://maps.geoapify.com https://*.razorpay.com",
  "connect-src": "'self' https://api.cloudinary.com https://api.geoapify.com https://*.razorpay.com",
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
  cacheLife: {
    // Owner-managed content: refreshed in the background about once a minute, and
    // still served for a week if the API is down.
    content: { stale: 300, revalidate: 60, expire: 604800 },
  },
  // With the account named, nobody else can have their photographs resized at our expense.
  images: { remotePatterns: [new URL(`https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME ?? "*"}/**`)] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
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
