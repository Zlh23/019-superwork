import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  turbopack: {
    // Keep package resolution inside UI ENV while allowing the UI to read the
    // sibling docs directory and the Backend ENV service assets.
    root: path.resolve(process.cwd(), ".."),
  },
  // 允许用 http://127.0.0.1:9664 打开，否则 /_next 被拦，React 点不动
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
