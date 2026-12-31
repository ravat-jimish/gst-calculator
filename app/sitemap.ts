import type { MetadataRoute } from "next";
import { publicUrl } from "../lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/privacy-policy", "/terms-and-conditions"].map((path) => ({
    url: publicUrl(path),
  }));
}
