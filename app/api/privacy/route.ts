import { db } from "@/lib/db";
import { getCustomerIdentity } from "@/lib/customer-session";
import {
  trustedPrivacyOrigin,
  verifyPrivacyIdentity,
} from "@/features/privacy/identity";
import { canCancelClosure, deletionSchedule } from "@/features/privacy/policy";

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};

export async function GET(request: Request) {
  const session = await getCustomerIdentity({ headers: request.headers });
  if (!session)
    return Response.json({}, { status: 401, headers: responseHeaders });
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      closureRequestedAt: true,
      deletionScheduledAt: true,
      closureSkipExport: true,
      privacyRequests: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          kind: true,
          status: true,
          createdAt: true,
          exportUntil: true,
          skippedExportWindow: true,
          cancelledAt: true,
        },
      },
    },
  });
  return Response.json(
    {
      closureRequestedAt: user?.closureRequestedAt ?? null,
      deletionScheduledAt: user?.deletionScheduledAt ?? null,
      skipExportWindow: user?.closureSkipExport ?? false,
      requests: user?.privacyRequests ?? [],
    },
    { headers: responseHeaders },
  );
}

export async function POST(request: Request) {
  if (!trustedPrivacyOrigin(request))
    return Response.json(
      { message: "Request origin is not allowed." },
      { status: 403, headers: responseHeaders },
    );
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return Response.json(
        { message: "Invalid privacy request." },
        { status: 400, headers: responseHeaders },
      );
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json(
      { message: "Invalid privacy request." },
      { status: 400, headers: responseHeaders },
    );
  }

  if (body.action !== "close" && body.action !== "cancel")
    return Response.json(
      { message: "Choose a valid privacy action." },
      { status: 400, headers: responseHeaders },
    );
  if (body.action === "cancel" && body.confirm !== "CANCEL")
    return Response.json(
      { message: "Type “CANCEL” to confirm." },
      { status: 400, headers: responseHeaders },
    );
  const verified = await verifyPrivacyIdentity(
    request,
    typeof body.password === "string" ? body.password : undefined,
  );
  if (!verified.ok)
    return Response.json(
      { message: verified.message },
      { status: verified.status, headers: responseHeaders },
    );

  const now = new Date();
  if (body.action === "close") {
    const skipExportWindow = body.skipExportWindow === true;
    const expected = skipExportWindow
      ? "DELETE MY ACCOUNT NOW"
      : "CLOSE MY ACCOUNT";
    if (body.confirm !== expected)
      return Response.json(
        { message: `Type “${expected}” to confirm.` },
        { status: 400, headers: responseHeaders },
      );
    const scheduledAt = deletionSchedule(now, skipExportWindow);
    const result = await db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: verified.userId },
          select: { deletionScheduledAt: true },
        });
        if (!user) return null;
        if (user.deletionScheduledAt) return "already-scheduled" as const;
        await tx.user.update({
          where: { id: verified.userId },
          data: {
            closureRequestedAt: now,
            deletionScheduledAt: scheduledAt,
            closureSkipExport: skipExportWindow,
          },
        });
        await tx.privacyRequest.create({
          data: {
            userId: verified.userId,
            kind: "ACCOUNT_CLOSURE",
            status: skipExportWindow ? "READY_FOR_DELETION" : "SCHEDULED",
            verifiedAt: verified.verifiedAt,
            verificationMethod: verified.verificationMethod,
            exportUntil: skipExportWindow ? null : scheduledAt,
            skippedExportWindow: skipExportWindow,
          },
        });
        return "scheduled" as const;
      },
      { isolationLevel: "Serializable" },
    );
    if (result !== "scheduled")
      return Response.json(
        {
          message:
            result === "already-scheduled"
              ? "Account closure is already scheduled."
              : "Account unavailable. Sign in again.",
        },
        {
          status: result === "already-scheduled" ? 409 : 404,
          headers: responseHeaders,
        },
      );
    return Response.json(
      {
        deletionScheduledAt: scheduledAt,
        skipExportWindow,
      },
      { headers: responseHeaders },
    );
  }

  const result = await db.$transaction(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: verified.userId },
        select: { deletionScheduledAt: true },
      });
      if (!user?.deletionScheduledAt) return "not-scheduled" as const;
      if (!canCancelClosure(user.deletionScheduledAt, now))
        return "too-late" as const;
      await tx.user.update({
        where: { id: verified.userId },
        data: {
          closureRequestedAt: null,
          deletionScheduledAt: null,
          closureSkipExport: false,
        },
      });
      await tx.privacyRequest.updateMany({
        where: {
          userId: verified.userId,
          kind: "ACCOUNT_CLOSURE",
          status: "SCHEDULED",
          cancelledAt: null,
        },
        data: { status: "CANCELLED", cancelledAt: now },
      });
      return "cancelled" as const;
    },
    { isolationLevel: "Serializable" },
  );
  if (result !== "cancelled")
    return Response.json(
      {
        message:
          result === "too-late"
            ? "The deletion deadline has passed; this closure can no longer be cancelled."
            : "No cancellable account closure was found.",
      },
      { status: 409, headers: responseHeaders },
    );
  return Response.json({ cancelled: true }, { headers: responseHeaders });
}
