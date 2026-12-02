import type { NextConfig } from "next";
import { appBasePath } from "./lib/app-path";
import { trustedAuthOrigins } from "./lib/auth-origins";

const config: NextConfig = {
  basePath: appBasePath,
  async headers() {
    return [{ source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "11mb",
      // Next compares hostnames (with ports), while Better Auth expects full origins.
      allowedOrigins: [...new Set(trustedAuthOrigins.map((origin) => new URL(origin).host))],
    },
  },
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "tesseract.js", "@tesseract.js-data/eng", "cloudinary"],
};

export default config;
