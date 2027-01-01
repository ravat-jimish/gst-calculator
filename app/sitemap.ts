import type { MetadataRoute } from "next";
import { publicUrl } from "../lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/privacy-policy", "/terms-and-conditions", "/legal"].map(
    (path) => ({
      url: publicUrl(path),
    }),
  );
}
