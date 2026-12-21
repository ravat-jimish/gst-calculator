import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { readInvoicePreferences } from "@/features/invoices/configuration/invoice-preferences";
import { cachedBusinessSelect, cachedPartySelect } from "@/lib/ledger-data";
import { cachedItemSelect } from "@/features/inventory/items/item-data";
import { phoneSandboxEnabled } from "@/lib/minimoth";
import { LoginForm } from "@/app/forms";
import { LedgerProvider } from "@/app/ledger-context";
import { LedgerWorkspace } from "@/app/ledger-workspace";
import { AuthFrame } from "@/app/auth-frame";
import { homeTitle, homeDescription, privateMetadata, publicMetadata } from "@/lib/seo";
import { matchWorkspacePath, workspaceTitle } from "@/lib/views";

const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

export type WorkspacePageProps = {
  searchParams: Promise<{ business?: string; month?: string; period?: string; saved?: string; view?: string; section?: string; invoiceSection?: string; details?: string; edit?: string;
    security?: string; auth?: string; forgot?: string; verified?: string; error?: string }>;
};

export async function generateMetadata({ searchParams }: WorkspacePageProps): Promise<Metadata> {
  const [query, session] = await Promise.all([searchParams, getSession()]);
  if (session) return { title: workspaceTitle(query), description: "Your LekhaVahi workspace.", robots: privateMetadata };
  if (query.auth || query.forgot || query.verified || query.error || query.view || query.business || query.section ||
      query.details || query.invoiceSection || query.edit || query.security || query.month || query.period || query.saved) {
    return { title: query.forgot === "1" ? "Request a password reset | LekhaVahi" : "Sign in | LekhaVahi", robots: privateMetadata };
  }
  return publicMetadata("/", homeTitle, homeDescription);
}

export async function WorkspaceEntry({ searchParams, signedInPath, invoiceId, emailMode }: WorkspacePageProps & { signedInPath?: string; invoiceId?: string; emailMode?: "signin" | "forgot" | "verified" }) {
  const query = { ...await searchParams, ...(emailMode ? { auth: "email" } : {}),
    ...(emailMode === "forgot" ? { forgot: "1" } : {}), ...(emailMode === "verified" ? { verified: "1" } : {}) };
  const session = await getSession();
  if (!session) return <AuthFrame>
    <LoginForm phoneSandbox={phoneSandboxEnabled()} startWithEmail={query.auth === "email"}
      startWithReset={query.forgot === "1"} signedInPath={signedInPath} verification={query.verified === "1" ? (query.error ? "error" : "success") : undefined} />
  </AuthFrame>;

  const invoice = invoiceId ? await db.builtInvoice.findFirst({
    where: { id: invoiceId, business: { ownerId: session.user.id } },
    select: { businessId: true },
  }) : undefined;
  if (invoiceId && !invoice) notFound();
  return <LedgerWorkspace userName={session.user.name} phoneSandbox={phoneSandboxEnabled()} invoiceBusinessId={invoice?.businessId} />;
}

export async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) return children;

  const ownerId = session.user.id;
  const [profile, credential, businesses, items, contacts] = await Promise.all([
    db.user.findUnique({
      where: { id: ownerId },
      select: {
        id: true, name: true, email: true, emailVerified: true, contactPhone: true, jobTitle: true,
        phoneNumber: true, phoneNumberVerified: true,
      },
    }),
    db.account.findFirst({
      where: { userId: ownerId, providerId: "credential", password: { not: null } }, select: { id: true },
    }),
    db.business.findMany({ where: { ownerId }, select: { ...cachedBusinessSelect, invoicePreferences: true } }),
    db.catalogItem.findMany({ where: { userId: ownerId }, select: cachedItemSelect }),
    db.tradingParty.findMany({ where: { userId: ownerId }, select: { ...cachedPartySelect, kind: true } }),
  ]);
  if (!profile) return null;

  return <LedgerProvider key={ownerId} snapshot={{
    owner: { ...profile, hasPassword: !!credential }, expiresAt: new Date(session.session.expiresAt).getTime(),
    businesses: businesses.map(({ invoicePreferences: _, ...business }) => business),
    invoicePreferences: Object.fromEntries(businesses.map(({ id, invoicePreferences }) => [id, readInvoicePreferences(invoicePreferences)])),
    items, contacts,
  }}>
    {children}
  </LedgerProvider>;
}

export function inventoryMetadata(): Metadata {
  return { title: "Inventory | LekhaVahi", robots: privateMetadata };
}


export async function workspaceScreenMetadata(path: string, searchParams: WorkspacePageProps["searchParams"]): Promise<Metadata> {
  return { title: workspaceTitle({ ...await searchParams, ...matchWorkspacePath(path) }), robots: privateMetadata };
}
