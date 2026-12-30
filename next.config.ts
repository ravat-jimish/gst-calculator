import { releaseVersionHeader } from "./lib/brand";
import type { NextConfig } from "next";
import packageInfo from "./package.json";
import { appBasePath } from "./lib/app-path";
import { trustedAuthOrigins } from "./lib/auth-origins";

const config: NextConfig = {
  basePath: appBasePath,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/",
        headers: [{ key: releaseVersionHeader, value: packageInfo.version }],
      },
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "11mb",
      // Next compares hostnames (with ports), while Better Auth expects full origins.
      allowedOrigins: [
        ...new Set(trustedAuthOrigins.map((origin) => new URL(origin).host)),
      ],
    },
  },
  outputFileTracingIncludes: {
    "/api/invoice-extraction": [
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/{cmaps,iccs,standard_fonts,wasm}/**/*",
      "./node_modules/@tesseract.js-data/eng/{index.js,package.json,4.0.0_best_int/eng.traineddata.gz}",
      "./node_modules/tesseract.js/src/**/*.js",
      "./node_modules/tesseract.js-core/{package.json,tesseract-core*.js,tesseract-core*.wasm}",
      "./node_modules/{bmp-js,is-url,regenerator-runtime,wasm-feature-detect}/**/*",
    ],
  },
  serverExternalPackages: [
    "pdfjs-dist",
    "@napi-rs/canvas",
    "tesseract.js",
    "@tesseract.js-data/eng",
    "cloudinary",
  ],
};

export default config;
