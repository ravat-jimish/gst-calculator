import {
  accessFor,
  permits,
  invoicePermission,
} from "@/features/business-team/access";
import type { InvoiceDraft } from "@/features/invoices/domain/invoice";
import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { getCustomerIdentity } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { readInvoicePreferences } from "@/features/invoices/configuration/invoice-preferences";
import { cachedBusinessSelect } from "@/lib/ledger-data";
import { phoneSandboxEnabled } from "@/lib/minimoth";
import { LoginForm } from "@/app/forms";
import { LedgerProvider } from "@/app/ledger-context";
import { LedgerWorkspace } from "@/app/ledger-workspace";
import { AuthFrame } from "@/app/auth-frame";
import {
  homeTitle,
  homeDescription,
  privateMetadata,
  publicMetadata,
} from "@/lib/seo";
import { matchWorkspacePath, workspaceTitle } from "@/lib/views";
import { activeConsentPolicies } from "@/features/legal/consent";

const getSession = cache(async () =>
  getCustomerIdentity({ headers: await headers() }),
);

export type WorkspacePageProps = {
  searchParams: Promise<{
    business?: string;
    month?: string;
    period?: string;
    saved?: string;
    view?: string;
    section?: string;
    invoiceSection?: string;
    details?: string;
    edit?: string;
    security?: string;
    auth?: string;
    forgot?: string;
    verified?: string;
    error?: string;
  }>;
};

export async function generateMetadata({
  searchParams,
}: WorkspacePageProps): Promise<Metadata> {
  const [query, session] = await Promise.all([searchParams, getSession()]);
  if (session)
    return {
      title: workspaceTitle(query),
      description: "Your LekhaVahi workspace.",
      robots: privateMetadata,
    };
  if (
    query.auth ||
    query.forgot ||
    query.verified ||
    query.error ||
    query.view ||
    query.business ||
    query.section ||
    query.details ||
    query.invoiceSection ||
    query.edit ||
    query.security ||
    query.month ||
    query.period ||
    query.saved
  ) {
    return {
      title:
        query.forgot === "1"
          ? "Request a password reset | LekhaVahi"
          : "Sign in | LekhaVahi",
      robots: privateMetadata,
    };
  }
  return publicMetadata("/", homeTitle, homeDescription);
}

export async function WorkspaceEntry({
  searchParams,
  signedInPath,
  invoiceId,
  emailMode,
}: WorkspacePageProps & {
  signedInPath?: string;
  invoiceId?: string;
  emailMode?: "signin" | "forgot" | "verified";
}) {
  const query = {
    ...(await searchParams),
    ...(emailMode ? { auth: "email" } : {}),
    ...(emailMode === "forgot" ? { forgot: "1" } : {}),
    ...(emailMode === "verified" ? { verified: "1" } : {}),
  };
  const session = await getSession();
  if (!session) {
    const consentPolicies = await activeConsentPolicies();
    return (
      <AuthFrame>
        <LoginForm
          phoneSandbox={phoneSandboxEnabled()}
          startWithEmail={query.auth === "email"}
          startWithReset={query.forgot === "1"}
          signedInPath={signedInPath}
          verification={
            query.verified === "1"
              ? query.error
                ? "error"
                : "success"
              : undefined
          }
          consentPolicies={{
            versions: {
              terms: consentPolicies.terms.version,
              privacy: consentPolicies.privacy.version,
            },
            termsHref: consentPolicies.terms.href,
            privacyHref: consentPolicies.privacy.href,
          }}
        />
      </AuthFrame>
    );
  }

  if (session.user.onboardingStep !== "complete") redirect("/onboarding");
  const invoice = invoiceId
    ? await db.builtInvoice.findFirst({
        where: { id: invoiceId },
        select: { businessId: true, document: true },
      })
    : undefined;
  if (
    invoiceId &&
    (!invoice ||
      !permits(
        (await accessFor(invoice.businessId, session.user.id))?.access,
        invoicePermission((invoice.document as InvoiceDraft).type, "view"),
      ))
  )
    notFound();
  return (
    <LedgerWorkspace
      userName={session.user.name}
      phoneSandbox={phoneSandboxEnabled()}
      invoiceBusinessId={invoice?.businessId}
    />
  );
}

export async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) return children;
  if (session.user.onboardingStep !== "complete") redirect("/onboarding");

  const ownerId = session.user.id;
  const [profile, credential, businesses] = await Promise.all([
    db.user.findUnique({
      where: { id: ownerId },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        contactPhone: true,
        jobTitle: true,
        phoneNumber: true,
        phoneNumberVerified: true,
      },
    }),
    db.account.findFirst({
      where: {
        userId: ownerId,
        providerId: "credential",
        password: { not: null },
      },
      select: { id: true },
    }),
    db.business.findMany({
      where: {
        OR: [
          { ownerId },
          {
            members: { some: { userId: ownerId, status: "ACTIVE" } },
            owner: { suspendedAt: null },
          },
        ],
      },
      select: {
        ...cachedBusinessSelect,
        invoicePreferences: true,
        suspendedAt: true,
      },
    }),
  ]);
  if (!profile) return null;

  const contexts = await Promise.all(
    businesses
      .filter((business) => !business.suspendedAt)
      .map(async (row) => ({ row, context: await accessFor(row.id, ownerId) })),
  );
  const activeBusinesses = contexts
    .filter(({ context }) => context)
    .map(({ row }) => row);
  const access = Object.fromEntries(
    contexts.flatMap(({ row, context }) =>
      context ? [[row.id, context.access]] : [],
    ),
  );
  const suspendedBusinessCount = businesses.length - activeBusinesses.length;
  return (
    <LedgerProvider
      key={`${ownerId}:${suspendedBusinessCount}:${JSON.stringify(access)}`}
      snapshot={{
        owner: { ...profile, hasPassword: !!credential },
        expiresAt: new Date(session.session.expiresAt).getTime(),
        businesses: activeBusinesses.map(
          ({ invoicePreferences: _, suspendedAt: __, ...business }) =>
            permits(access[business.id], "business.view")
              ? business
              : {
                  ...business,
                  ownerName: null,
                  constitution: null,
                  address: ["SALE", "PURCHASE"].some((type) =>
                    ["create", "edit", "draft.save"].some((action) =>
                      permits(
                        access[business.id],
                        invoicePermission(type, action),
                      ),
                    ),
                  )
                    ? business.address
                    : null,
                },
        ),
        suspendedBusinessCount,
        access,
        invoicePreferences: Object.fromEntries(
          activeBusinesses.map(({ id, invoicePreferences }) => [
            id,
            readInvoicePreferences(
              permits(access[id], "invoice.settings.view") ||
                ["SALE", "PURCHASE"].some((type) =>
                  ["view", "create", "edit", "draft.save"].some((action) =>
                    permits(access[id], invoicePermission(type, action)),
                  ),
                )
                ? invoicePreferences
                : null,
            ),
          ]),
        ),
      }}
    >
      {children}
    </LedgerProvider>
  );
}

export function inventoryMetadata(): Metadata {
  return { title: "Inventory | LekhaVahi", robots: privateMetadata };
}

export async function workspaceScreenMetadata(
  path: string,
  searchParams: WorkspacePageProps["searchParams"],
): Promise<Metadata> {
  return {
    title: workspaceTitle({
      ...(await searchParams),
      ...matchWorkspacePath(path),
    }),
    robots: privateMetadata,
  };
}
