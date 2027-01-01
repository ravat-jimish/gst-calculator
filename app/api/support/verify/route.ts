import { timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { gstinPattern } from "@/lib/business";
import { db } from "@/lib/db";
import { normalizeIndianPhone, phoneOnlyEmailSuffix } from "@/lib/phone";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};

function response(registered: boolean, status = 200) {
  return Response.json({ registered }, { status, headers });
}

function trustedCaller(request: Request) {
  const secret = process.env.SUPPORT_VERIFICATION_KEY;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  return (
    received.length === expected.length && timingSafeEqual(expected, received)
  );
}

// GET /api/support/verify?gstin=... or ?email=... or ?mobile=...
// When several identifiers are supplied, they must belong to the same registration.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const gstin = params.get("gstin")?.trim().toUpperCase();
  const email = params.get("email")?.trim().toLowerCase();
  const mobile = params.get("mobile")?.trim();
  for (const key of ["gstin", "email", "mobile"]) {
    if (
      params.getAll(key).length > 1 ||
      (params.has(key) && !params.get(key)?.trim())
    ) {
      return response(false, 400);
    }
  }
  if (!gstin && !email && !mobile) return response(false, 400);
  if ((email || mobile) && !trustedCaller(request)) return response(false, 401);
  if (gstin && !new RegExp(`^${gstinPattern}$`).test(gstin))
    return response(false, 400);
  if (
    email &&
    (email.length > 254 ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))
  ) {
    return response(false, 400);
  }
  const phone = mobile ? normalizeIndianPhone(mobile) : null;
  if (mobile && !phone) return response(false, 400);
  if (email?.endsWith(phoneOnlyEmailSuffix)) return response(false);

  const account: Prisma.UserWhereInput = {
    suspendedAt: null,
    ...(email && {
      email: { equals: email, mode: "insensitive" },
      emailVerified: true,
    }),
    ...(phone && { phoneNumber: phone, phoneNumberVerified: true }),
  };
  try {
    const business = await db.business.findFirst({
      where: {
        ...(gstin && { gstin }),
        suspendedAt: null,
        owner: { suspendedAt: null },
        OR: [
          { owner: account },
          { members: { some: { status: "ACTIVE", user: account } } },
        ],
      },
      select: { id: true },
    });
    return response(Boolean(business));
  } catch {
    return response(false, 503);
  }
}
