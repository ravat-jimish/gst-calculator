import { db } from "@/lib/db";
import { getCustomerIdentity } from "@/lib/customer-session";
import { trustedPrivacyOrigin } from "@/features/privacy/identity";

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};

export async function GET(request: Request) {
  const session = await getCustomerIdentity({ headers: request.headers });
  if (!session)
    return Response.json([], { status: 401, headers: responseHeaders });
  const notices = await db.securityIncidentNotice.findMany({
    where: { userId: session.user.id, readAt: null },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      businessNames: true,
      createdAt: true,
      incident: {
        select: { title: true, details: true, reportedAt: true },
      },
    },
  });
  return Response.json(notices, { headers: responseHeaders });
}

export async function POST(request: Request) {
  if (!trustedPrivacyOrigin(request))
    return Response.json(
      { message: "Request origin is not allowed." },
      { status: 403, headers: responseHeaders },
    );
  const session = await getCustomerIdentity({ headers: request.headers });
  if (!session)
    return Response.json(
      { message: "Sign in again." },
      { status: 401, headers: responseHeaders },
    );
  let noticeId = "";
  try {
    const body: unknown = await request.json();
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      !("noticeId" in body) ||
      typeof body.noticeId !== "string"
    )
      return Response.json(
        { message: "Choose a valid incident notice." },
        { status: 400, headers: responseHeaders },
      );
    noticeId = body.noticeId;
  } catch {
    return Response.json(
      { message: "Choose a valid incident notice." },
      { status: 400, headers: responseHeaders },
    );
  }
  if (!noticeId || noticeId.length > 100)
    return Response.json(
      { message: "Choose a valid incident notice." },
      { status: 400, headers: responseHeaders },
    );
  await db.securityIncidentNotice.updateMany({
    where: { id: noticeId, userId: session.user.id, readAt: null },
    data: { readAt: new Date() },
  });
  return Response.json({ read: true }, { headers: responseHeaders });
}
