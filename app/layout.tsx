import { brandName } from "../lib/brand";
import localFont from "next/font/local";
import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { appPath } from "../lib/app-path";
import { paletteVariables } from "../lib/palette";
import { LedgerBackdrop } from "./ledger-backdrop";
import { AppleLaunchImages } from "@/features/pwa/apple-launch-images";
import { InstallProvider } from "@/features/pwa/install";
import { ToastProvider } from "./toast";
import "./theme.css";
import "./style.css";
import "./workspace-loader.css";
import "@/features/inventory/barcodes/barcode.css";

const manrope = localFont({
  src: "./fonts/manrope-latin.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-manrope",
});

export const metadata: Metadata = {
  title: brandName,
  applicationName: brandName,
  icons: {
    icon: [
      { url: appPath("/favicon-16.png"), type: "image/png", sizes: "16x16" },
      { url: appPath("/favicon-32.png"), type: "image/png", sizes: "32x32" },
      { url: appPath("/favicon.png"), type: "image/png", sizes: "96x96" },
    ],
    apple: {
      url: appPath("/apple-touch-icon.png"),
      sizes: "180x180",
      type: "image/png",
    },
  },
  description: "Track sales, purchases and estimated GST by registration.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en-IN"
      className={manrope.variable}
      style={
        {
          ...paletteVariables,
          "--brand-name": JSON.stringify(brandName),
        } as CSSProperties
      }
    >
      <head>
        {/* Keep the install manifest in the head when route metadata is streamed. */}
        <link rel="manifest" href={appPath("/manifest.webmanifest")} />
        <meta name="apple-mobile-web-app-title" content={brandName} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        <AppleLaunchImages />
      </head>
      {/* Writing assistants can add data attributes to the body before hydration. */}
      <body suppressHydrationWarning>
        <LedgerBackdrop />
        <ToastProvider>
          <InstallProvider>{children}</InstallProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
