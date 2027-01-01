import { getCustomerIdentity } from "@/lib/customer-session";
import {
  analyticsConsentExpiry,
  hasActiveAnalyticsConsent,
} from "@/lib/analytics-consent";
import { db } from "@/lib/db";
import { headers } from "next/headers";

export async function GET() {
  const session = await getCustomerIdentity({ headers: await headers() });
  if (!session)
    return Response.json(
      { error: "Sign in to manage analytics consent." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  const latest = await db.analyticsConsent.findUnique({
    where: { userId: session.user.id },
    select: { enabled: true, expiresAt: true },
  });
  const enabled = hasActiveAnalyticsConsent(latest);
  return Response.json(
    {
      enabled,
      expiresAt: enabled ? (latest?.expiresAt.toISOString() ?? null) : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const session = await getCustomerIdentity({ headers: await headers() });
  if (!session)
    return Response.json(
      { error: "Sign in to manage analytics consent." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Send a valid analytics consent choice." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("enabled" in body) ||
    typeof body.enabled !== "boolean"
  ) {
    return Response.json(
      { error: "Send a valid analytics consent choice." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const decidedAt = new Date();
  const expiresAt = analyticsConsentExpiry(decidedAt);
  const consent = await db.analyticsConsent.upsert({
    where: { userId: session.user.id },
    create: {
      userId: session.user.id,
      enabled: body.enabled,
      decidedAt,
      expiresAt,
    },
    update: { enabled: body.enabled, decidedAt, expiresAt },
    select: { enabled: true, expiresAt: true },
  });
  return Response.json(
    { enabled: consent.enabled, expiresAt: consent.expiresAt.toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
