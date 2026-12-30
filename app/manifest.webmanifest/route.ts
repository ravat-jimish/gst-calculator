import { brandName } from "@/lib/brand";
import type { MetadataRoute } from "next";
import { appPath } from "@/lib/app-path";
import { palette } from "@/lib/palette";

const manifest: MetadataRoute.Manifest = {
  id: appPath("/"),
  name: brandName,
  short_name: brandName,
  description: "Manage invoices, payments, inventory and GST.",
  lang: "en-IN",
  scope: appPath("/"),
  start_url: appPath("/"),
  display: "standalone",
  background_color: palette.forest,
  theme_color: palette.forest,
  icons: [
    {
      src: appPath("/app-icon-192.png"),
      sizes: "192x192",
      type: "image/png",
      purpose: "any",
    },
    {
      src: appPath("/app-icon-512.png"),
      sizes: "512x512",
      type: "image/png",
      purpose: "any",
    },
    {
      src: appPath("/app-icon-maskable.png"),
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
};

export function GET() {
  return Response.json(manifest, {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "no-cache",
    },
  });
}
