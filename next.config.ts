import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 允许用 http://127.0.0.1:9664 打开，否则 /_next 被拦，React 点不动
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
