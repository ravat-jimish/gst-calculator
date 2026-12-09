import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { readInvoicePreferences } from "@/features/invoices/configuration/invoice-preferences";
import { cachedBusinessSelect, cachedEntrySelect, cachedOpeningSelect, cachedPartySelect, toCachedEntry } from "@/lib/ledger-data";
import { cachedItemSelect } from "@/features/inventory/items/item-data";
import { cachedReceiptSelect, toCachedReceipt } from "@/features/payments/receivables";
import { phoneSandboxEnabled } from "@/lib/minimoth";
import { LoginForm } from "@/app/forms";
import { LedgerProvider } from "@/app/ledger-context";
import { LedgerWorkspace } from "@/app/ledger-workspace";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { Brand } from "@/app/shell";
import { version } from "@/package.json";
import { homeTitle, homeDescription, privateMetadata, publicMetadata } from "@/lib/seo";
import { inventoryPath, workspaceTitle } from "@/lib/views";

const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

type PageProps = {
  searchParams: Promise<{ business?: string; month?: string; period?: string; saved?: string; view?: string; section?: string; invoiceSection?: string; details?: string; edit?: string;
    security?: string; auth?: string; forgot?: string; verified?: string; error?: string }>;
};

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const [query, session] = await Promise.all([searchParams, getSession()]);
  if (session) return { title: workspaceTitle(query), description: "Your GST Ledger workspace.", robots: privateMetadata };
  if (query.auth || query.forgot || query.verified || query.error || query.view || query.business || query.section ||
      query.details || query.invoiceSection || query.edit || query.security || query.month || query.period || query.saved) {
    return { title: query.forgot === "1" ? "Request a password reset | GST Ledger" : "Sign in | GST Ledger", robots: privateMetadata };
  }
  return publicMetadata("/", homeTitle, homeDescription);
}

export async function WorkspaceEntry({ searchParams, inventory = false }: PageProps & { inventory?: boolean }) {
  const query = await searchParams;
  const session = await getSession();
  if (!session) return <main className="login">
    <h1 className="login-brand"><Brand /></h1>
    <section className="panel">
      {query.verified === "1" && query.error && <p className="error">This verification link is invalid or expired.</p>}
      <LoginForm phoneSandbox={phoneSandboxEnabled()} startWithEmail={query.auth === "email"}
        startWithReset={query.forgot === "1"} signedInPath={inventory ? inventoryPath : undefined} verification={query.verified === "1" ? (query.error ? "error" : "success") : undefined} />
    </section>
    <footer className="login-version">Version {version}</footer>
  </main>;

  return <LedgerWorkspace phoneSandbox={phoneSandboxEnabled()} />;
}

export async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) return children;

  const ownerId = session.user.id;
  const [profile, credential, businesses, entries, openings, invoices, items, contacts, receipts, stockMovements, stockLevels] = await Promise.all([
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
    db.entry.findMany({ where: { business: { ownerId } }, select: cachedEntrySelect }),
    db.openingCredit.findMany({ where: { business: { ownerId } }, select: cachedOpeningSelect }),
    db.builtInvoice.findMany({ where: { business: { ownerId } }, orderBy: { updatedAt: "desc" },
      select: { id: true, businessId: true, document: true, status: true, template: true, totalMinor: true,
        entry: { select: { id: true, invoiceDocument: true } } } }),
    db.catalogItem.findMany({ where: { userId: ownerId }, select: cachedItemSelect }),
    db.tradingParty.findMany({ where: { userId: ownerId }, select: { ...cachedPartySelect, kind: true } }),
    db.paymentReceipt.findMany({ where: { business: { ownerId } }, select: cachedReceiptSelect }),
    db.stockMovement.findMany({ where: { business: { ownerId } } }),
    db.stockLevel.findMany({ where: { business: { ownerId } }, select: { businessId: true, itemId: true, reorderAtMilli: true } }),
  ]);
  if (!profile) return null;

  return <LedgerProvider key={ownerId} snapshot={{
    owner: { ...profile, hasPassword: !!credential }, expiresAt: new Date(session.session.expiresAt).getTime(),
    businesses: businesses.map(({ invoicePreferences: _, ...business }) => business),
    invoicePreferences: Object.fromEntries(businesses.map(({ id, invoicePreferences }) => [id, readInvoicePreferences(invoicePreferences)])),
    entries: entries.map(toCachedEntry), openings, items, contacts, receipts: receipts.map(toCachedReceipt), stockMovements, stockLevels,
    invoices: invoices.map(({ document, entry, totalMinor, ...invoice }) => ({
      ...invoice, draft: document,
      ledgerSource: entry ? { entryId: entry.id, hasPdf: entry.invoiceDocument != null, total: totalMinor } : undefined,
    }) as InvoiceRecord),
  }}>
    {children}
  </LedgerProvider>;
}

export function inventoryMetadata(): Metadata {
  return { title: "Inventory | GST Ledger", robots: privateMetadata };
}

