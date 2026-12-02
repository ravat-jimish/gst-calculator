import { headers } from "next/headers";
import { auth } from "../lib/auth";
import { db } from "../lib/db";
import { cachedBusinessSelect, cachedEntrySelect, cachedOpeningSelect, toCachedEntry } from "../lib/ledger-data";
import { phoneSandboxEnabled } from "../lib/minimoth";
import { LoginForm } from "./forms";
import { LedgerProvider } from "./ledger-context";
import { LedgerWorkspace } from "./ledger-workspace";
import { Brand } from "./shell";

export default async function Home({ searchParams }: {
  searchParams: Promise<{ business?: string; month?: string; period?: string; saved?: string; view?: string; section?: string; details?: string; edit?: string;
    security?: string; auth?: string; forgot?: string; verified?: string; error?: string }>;
}) {
  const query = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return <main className="login">
    <div className="login-brand"><Brand /></div>
    <section className="panel">
      <h1>Business GST ledger</h1>
      {query.verified === "1" && query.error && <p className="error">This verification link is invalid or expired.</p>}
      <LoginForm phoneSandbox={phoneSandboxEnabled()} startWithEmail={query.auth === "email"}
        startWithReset={query.forgot === "1"} verification={query.verified === "1" ? (query.error ? "error" : "success") : undefined} />
    </section>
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
