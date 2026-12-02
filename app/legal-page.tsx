import type { ReactNode } from "react";
import Link from "next/link";
import { legalRevision, privacyPath, termsPath } from "../lib/legal";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return <main className="container legal-page">
    <Link className="text-link" href="/">GST Ledger</Link>
    <article className="panel legal-document">
      <header><h1>{title}</h1><p className="muted">Effective <time dateTime={legalRevision}>2 December 2026</time></p></header>
      {children}
    </article>
    <nav className="legal-links" aria-label="Legal documents">
      <Link href={privacyPath}>Privacy Policy</Link>
      <Link href={termsPath}>Terms and Conditions</Link>
    </nav>
  </main>;
}

export function LegalContact() {
  const email = process.env.LEGAL_CONTACT_EMAIL;
  return email ? <>Email <a href={`mailto:${email}`}>{email}</a> to contact the GST Ledger operator.</>
    : <>Contact the GST Ledger operator who provided your access.</>;
}
