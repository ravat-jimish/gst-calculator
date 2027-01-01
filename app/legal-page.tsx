import type { ReactNode } from "react";
import Link from "next/link";
import { Brand } from "./shell";
import {
  brandStoryPath,
  legalRevision,
  privacyPath,
  termsPath,
} from "../lib/legal";

export function LegalPage({
  title,
  currentPath,
  effectiveDate,
  children,
}: {
  title: string;
  currentPath: string;
  effectiveDate?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="legal-brandbar">
        <div className="container legal-brandbar-content">
          <Link className="brand-link" href="/">
            <Brand />
          </Link>
        </div>
      </header>
      <main className="container legal-page">
        <nav
          className="panel legal-links legal-page-nav"
          aria-label="About LekhaVahi"
        >
          <Link
            href={privacyPath}
            aria-current={currentPath === privacyPath ? "page" : undefined}
          >
            Privacy Policy
          </Link>
          <Link
            href={termsPath}
            aria-current={currentPath === termsPath ? "page" : undefined}
          >
            Terms and Conditions
          </Link>
          <Link
            href="/legal"
            aria-current={currentPath === "/legal" ? "page" : undefined}
          >
            All policies
          </Link>
          <Link
            href={brandStoryPath}
            aria-current={currentPath === brandStoryPath ? "page" : undefined}
          >
            Brand Story
          </Link>
        </nav>
        <article className="panel legal-document">
          <header className="legal-document-heading">
            <h1>{title}</h1>
            {(currentPath === termsPath || currentPath === privacyPath) && (
              <p className="legal-effective-date">
                Effective <time dateTime={legalRevision}>2 December 2026</time>
              </p>
            )}
            {effectiveDate && (
              <p className="legal-effective-date">{effectiveDate}</p>
            )}
          </header>
          {children}
        </article>
      </main>
    </>
  );
}

export function LegalContact() {
  const email = process.env.LEGAL_CONTACT_EMAIL;
  return email ? (
    <>
      Email <a href={`mailto:${email}`}>{email}</a> to contact the LekhaVahi
      operator.
    </>
  ) : (
    <>Contact the LekhaVahi operator who provided your access.</>
  );
}
