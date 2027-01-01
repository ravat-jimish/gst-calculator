import { timingSafeEqual } from "node:crypto";
import { runRetentionCleanup } from "@/features/privacy/retention-cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return null;
  const supplied = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  return (
    suppliedBytes.length === expectedBytes.length &&
    timingSafeEqual(suppliedBytes, expectedBytes)
  );
}

export async function GET(request: Request) {
  const isAuthorized = authorized(request);
  if (isAuthorized === null)
    return Response.json(
      { message: "Retention cleanup is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  if (!isAuthorized)
    return Response.json(
      { message: "Unauthorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );

  const result = await runRetentionCleanup();
  return Response.json(
    {
      invitationsDeleted: result.invitationsDeleted,
      accountsDeleted: result.accountsDeleted,
      legalEvidenceDeleted: result.legalEvidenceDeleted,
      billingRecordsDeleted: result.billingRecordsDeleted,
      incidentEmailsSent: result.incidentEmailsSent,
      incidentEmailsQueued: result.incidentEmailsQueued,
      failed: result.failures.length,
    },
    {
      status: result.failures.length ? 500 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
