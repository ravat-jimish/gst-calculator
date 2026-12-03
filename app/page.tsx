import type { Metadata } from "next";
import { cache } from "react";
import { headers } from "next/headers";
import { auth } from "../lib/auth";
import { db } from "../lib/db";
import { cachedBusinessSelect, cachedEntrySelect, cachedOpeningSelect, toCachedEntry } from "../lib/ledger-data";
import { phoneSandboxEnabled } from "../lib/minimoth";
import { LoginForm } from "./forms";
import { LedgerProvider } from "./ledger-context";
import { LedgerWorkspace } from "./ledger-workspace";
import { Brand } from "./shell";
import { version } from "../package.json";
import { homeTitle, homeDescription, privateMetadata, publicMetadata } from "../lib/seo";
import { workspaceTitle } from "../lib/views";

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

export default async function Home({ searchParams }: PageProps) {
  const query = await searchParams;
  const session = await getSession();
  if (!session) return <main className="login">
    <h1 className="login-brand"><Brand /></h1>
    <section className="panel">
      {query.verified === "1" && query.error && <p className="error">This verification link is invalid or expired.</p>}
      <LoginForm phoneSandbox={phoneSandboxEnabled()} startWithEmail={query.auth === "email"}
        startWithReset={query.forgot === "1"} verification={query.verified === "1" ? (query.error ? "error" : "success") : undefined} />
    </section>
    <footer className="login-version">Version {version}</footer>
  </main>;

  const ownerId = session.user.id;
  const [profile, credential, businesses, entries, openings] = await Promise.all([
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
    db.business.findMany({ where: { ownerId }, select: cachedBusinessSelect }),
    db.entry.findMany({ where: { business: { ownerId } }, select: cachedEntrySelect }),
    db.openingCredit.findMany({ where: { business: { ownerId } }, select: cachedOpeningSelect }),
  ]);
  if (!profile) return null;

  return <LedgerProvider key={ownerId} snapshot={{
    owner: { ...profile, hasPassword: !!credential }, expiresAt: new Date(session.session.expiresAt).getTime(),
    businesses, entries: entries.map(toCachedEntry), openings,
  }}>
    <LedgerWorkspace phoneSandbox={phoneSandboxEnabled()} />
  </LedgerProvider>;
}
