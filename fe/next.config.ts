import type { NextConfig } from "next";

const apiUrl = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,
  async rewrites() {
    return [{ source: "/backend/:path*", destination: `${apiUrl}/:path*` }];
  },
  async redirects() {
    return [
      {
        source: "/missing-contacts",
        destination: "/leads?chip=missing",
        permanent: false,
      },
      {
        source: "/imports",
        destination: "/leads?tab=imports",
        permanent: false,
      },
      {
        source: "/admin",
        destination: "/settings?tab=users",
        permanent: false,
      },
      { source: "/follow-ups", destination: "/outreach", permanent: false },
      { source: "/content", destination: "/assets", permanent: false },
      { source: "/imports/:id", destination: "/leads", permanent: false },
    ];
  },
};

export default nextConfig;
