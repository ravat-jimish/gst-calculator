import { brandName } from "./brand";
import type { Metadata } from "next";
import { appPath } from "./app-path";

export const siteName = brandName;
export const homeTitle = `${brandName} for Indian Businesses`;
export const homeDescription =
  "Track GST on sales and purchases, manage multiple GST registrations, and estimate GST payable and input tax credit in one ledger.";
const siteOrigin =
  process.env.GST_LEDGER_CANONICAL_ORIGIN || "https://app.jimishravat.in";

export const privateMetadata: Metadata["robots"] = {
  index: false,
  follow: false,
};

export function publicUrl(path = "/") {
  return new URL(appPath(path), siteOrigin).href;
}

export function publicMetadata(
  path: string,
  title: string,
  description: string,
): Metadata {
  const url = publicUrl(path);
  const fullTitle = path === "/" ? title : `${title} | ${siteName}`;
  return {
    title: fullTitle,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName,
      title: fullTitle,
      description,
      url,
      locale: "en_IN",
    },
    twitter: { card: "summary", title: fullTitle, description },
  };
}
