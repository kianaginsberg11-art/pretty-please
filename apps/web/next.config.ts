import type { NextConfig } from "next";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseWs = supabase.replace(/^http/, "ws");
const dev = process.env.NODE_ENV !== "production";
// Card checkout, payout setup and the subscription billing pages are hosted by Stripe.
// STRIPE_API_BASE is only set for automated tests against the local Stripe stand-in.
const stripeHosts = ["https://checkout.stripe.com", "https://connect.stripe.com", process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE).origin : ""].join(" ").trim();

// Content Security Policy: only this site and the Supabase project. Inline scripts
// are allowed because Next.js streams its hydration data inline.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`.trim(),
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabaseWs}`.trim(),
  "frame-ancestors 'none'",
  // Sign-in with Google or Apple submits a form that redirects through Supabase to the provider;
  // payment buttons redirect to Stripe's hosted pages.
  `form-action 'self' ${supabase} https://accounts.google.com https://appleid.apple.com ${stripeHosts}`.trim(),
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@pp/core", "@pp/ui-tokens"],
  poweredByHeader: false,
  experimental: {
    // Photos are resized in the browser first (about 300 KB each); this leaves room
    // for a batch of six plus a license PDF.
    serverActions: { bodySizeLimit: "12mb" },
  },
  images: {
    remotePatterns: [
      // Supabase Storage public buckets (portfolio, avatars, reviews).
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
