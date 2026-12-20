import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: "http://127.0.0.1:8100/api/:path*" },
      { source: "/_AMapService/:path*", destination: "http://127.0.0.1:8100/_AMapService/:path*" }];
  },
};
export default nextConfig;
