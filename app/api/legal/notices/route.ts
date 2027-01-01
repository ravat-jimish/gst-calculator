import { getCustomerIdentity } from "@/lib/customer-session";
import {
  activeConsentPolicies,
  dpaNoticePolicies,
} from "@/features/legal/consent";
import { policyVersionPath } from "@/lib/legal-releases";
import { db } from "@/lib/db";
import { headers } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { todayForPolicies } from "@/lib/legal-releases";

async function privacyNoticePolicy() {
  const upcoming = await db.legalRelease.findFirst({
    where: {
      documentKey: "privacy",
      requiresAcceptance: true,
      effectiveDate: { gt: todayForPolicies() },
    },
    orderBy: { effectiveDate: "asc" },
    select: { revision: true, title: true, effectiveDate: true },
  });
  if (upcoming)
    return {
      version: `release:${upcoming.revision}`,
      title: upcoming.title,
      effectiveDate: upcoming.effectiveDate.toISOString().slice(0, 10),
      href: policyVersionPath("privacy", upcoming.revision),
    };
  const policies = await activeConsentPolicies();
  return {
    version: policies.privacy.version,
    title: "Privacy Policy",
    effectiveDate: null,
    href: policies.privacy.href,
  };
}

export async function GET() {
  const session = await getCustomerIdentity({ headers: await headers() });
  if (!session)
    return Response.json(null, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  const [privacyPolicy, dpaPolicies] = await Promise.all([
    privacyNoticePolicy(),
    dpaNoticePolicies(),
  ]);
  const [privacyAcknowledgement, businesses] = await Promise.all([
    db.policyAcknowledgement.findUnique({
      where: {
        userId_policyKey_version: {
          userId: session.user.id,
          policyKey: "privacy",
          version: privacyPolicy.version,
        },
      },
      select: { userId: true },
    }),
    db.business.findMany({
      where: {
        suspendedAt: null,
        OR: [
          { ownerId: session.user.id },
          { representatives: { some: { userId: session.user.id } } },
          {
            members: {
              some: { userId: session.user.id, status: "ACTIVE" },
            },
          },
        ],
      },
      select: {
        id: true,
        name: true,
        ownerId: true,
        owner: { select: { emailVerified: true } },
        representatives: {
          where: { userId: session.user.id },
          select: { userId: true },
        },
      },
    }),
  ]);
  const acceptances = await db.businessLegalAcceptance.findMany({
    where: {
      businessId: { in: businesses.map((business) => business.id) },
      version: { in: dpaPolicies.map((policy) => policy.version) },
    },
    select: { businessId: true, version: true },
  });
  const acceptedDpaVersions = new Map(
    businesses.map((business) => [business.id, new Set<string>()]),
  );
  for (const acceptance of acceptances)
    acceptedDpaVersions.get(acceptance.businessId)?.add(acceptance.version);
  const dpaNotices = businesses.flatMap((business) => {
    const accepted = acceptedDpaVersions.get(business.id)!;
    return dpaPolicies
      .filter((policy) => !accepted.has(policy.version))
      .map((policy) => ({
        businessId: business.id,
        businessName: business.name,
        version: policy.version,
        title: policy.title,
        effectiveDate: policy.effectiveDate.toISOString().slice(0, 10),
        href: policyVersionPath("dpa", policy.revision),
        canAccept:
          session.user.emailVerified &&
          business.owner.emailVerified &&
          (business.ownerId === session.user.id ||
            business.representatives.length > 0),
        ownerEmailVerified: business.owner.emailVerified,
        representative:
          business.ownerId !== session.user.id &&
          business.representatives.length > 0,
      }));
  });
  return Response.json(
    {
      privacy: privacyAcknowledgement
        ? null
        : {
            ...privacyPolicy,
          },
      dpa: dpaNotices,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const session = await getCustomerIdentity({ headers: await headers() });
  if (!session)
    return Response.json(
      { error: "Sign in to respond to this notice." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Send a valid notice response." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("policy" in body) ||
    !("version" in body) ||
    typeof body.policy !== "string" ||
    typeof body.version !== "string"
  )
    return Response.json(
      { error: "Send a valid notice response." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  if (body.policy === "privacy") {
    const policy = await privacyNoticePolicy();
    if (body.version !== policy.version)
      return Response.json(
        { error: "The Privacy Policy changed. Refresh and review it again." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    await db.policyAcknowledgement.createMany({
      data: {
        userId: session.user.id,
        policyKey: "privacy",
        version: body.version,
        method: "privacy_reminder",
      },
      skipDuplicates: true,
    });
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  if (
    body.policy !== "dpa" ||
    !/^release:[1-9]\d*$/.test(body.version) ||
    !("businessId" in body) ||
    typeof body.businessId !== "string"
  )
    return Response.json(
      { error: "Send a valid notice response." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  const version = body.version;
  const businessId = body.businessId;
  try {
    const issue = await db.$transaction(
      async (tx) => {
        const revision = Number(version.slice("release:".length));
        const policy = await tx.legalRelease.findFirst({
          where: {
            documentKey: "dpa",
            revision,
            requiresAcceptance: true,
          },
          select: { revision: true },
        });
        if (!policy) return "This DPA version is unavailable.";
        const user = await tx.user.findUnique({
          where: { id: session.user.id, suspendedAt: null },
          select: { email: true, emailVerified: true },
        });
        const business = await tx.business.findFirst({
          where: {
            id: businessId,
            suspendedAt: null,
            owner: { suspendedAt: null },
          },
          select: {
            ownerId: true,
            owner: { select: { emailVerified: true } },
            representatives: {
              where: { userId: session.user.id },
              select: { userId: true },
            },
          },
        });
        if (!user?.emailVerified)
          return "Verify your email before accepting a business DPA.";
        if (!business?.owner.emailVerified)
          return "The business owner must verify their email before the DPA can be accepted.";
        const role =
          business.ownerId === session.user.id
            ? "OWNER"
            : business.representatives.length
              ? "REPRESENTATIVE"
              : null;
        if (!role)
          return "Only the business owner or a designated representative can accept this DPA.";
        await tx.businessLegalAcceptance.createMany({
          data: {
            businessId,
            version,
            acceptedById: session.user.id,
            acceptedByEmail: user.email,
            acceptedByRole: role,
          },
          skipDuplicates: true,
        });
        return null;
      },
      { isolationLevel: "Serializable" },
    );
    if (issue)
      return Response.json(
        { error: issue },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return Response.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    return Response.json(
      { error: "Could not record this DPA acceptance. Try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
