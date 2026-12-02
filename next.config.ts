import type { NextConfig } from "next";
import { appBasePath } from "./lib/app-path";

const config: NextConfig = {
  basePath: appBasePath,
  async headers() {
    return [{ source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "tesseract.js", "@tesseract.js-data/eng", "cloudinary"],
};

export default config;
