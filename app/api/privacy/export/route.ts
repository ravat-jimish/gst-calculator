import { canExportDuringClosure } from "@/features/privacy/policy";
import { ownerDataExport } from "@/features/privacy/export";
import {
  trustedPrivacyOrigin,
  verifyPrivacyIdentity,
} from "@/features/privacy/identity";
import { db } from "@/lib/db";
import { getCustomerIdentity } from "@/lib/customer-session";

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export async function POST(request: Request) {
  if (!trustedPrivacyOrigin(request))
    return Response.json(
      { message: "Request origin is not allowed." },
      { status: 403, headers: responseHeaders },
    );
  const session = await getCustomerIdentity({ headers: request.headers });
  if (!session)
    return Response.json(
      { message: "Sign in again to continue." },
      { status: 401, headers: responseHeaders },
    );
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { message: "Invalid export request." },
      { status: 400, headers: responseHeaders },
    );
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return Response.json(
      { message: "Invalid export request." },
      { status: 400, headers: responseHeaders },
    );
  const password =
    "password" in body && typeof body.password === "string"
      ? body.password
      : undefined;
  const verified = await verifyPrivacyIdentity(request, password);
  if (!verified.ok)
    return Response.json(
      { message: verified.message },
      { status: verified.status, headers: responseHeaders },
    );
  const user = await db.user.findUnique({
    where: { id: verified.userId },
    select: { deletionScheduledAt: true, closureSkipExport: true },
  });
  if (
    !user ||
    !canExportDuringClosure(
      user.deletionScheduledAt,
      user.closureSkipExport,
      new Date(),
    )
  )
    return Response.json(
      { message: "The account export window has closed." },
      { status: 403, headers: responseHeaders },
    );
  await db.privacyRequest.create({
    data: {
      userId: verified.userId,
      kind: "DATA_EXPORT",
      status: "REQUESTED",
      verifiedAt: verified.verifiedAt,
      verificationMethod: verified.verificationMethod,
      exportUntil: user.deletionScheduledAt,
    },
  });
  const archive = await ownerDataExport(verified.userId, request.signal);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(archive, {
    headers: {
      ...responseHeaders,
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="lekhavahi-account-export-${date}.zip"`,
    },
  });
}
