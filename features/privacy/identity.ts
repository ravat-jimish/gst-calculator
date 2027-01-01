import { APIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { trustedAuthOrigins } from "@/lib/auth-origins";
import { getCustomerIdentity } from "@/lib/customer-session";
import { db } from "@/lib/db";

const recentSessionWindowMs = 5 * 60 * 1000;

export type PrivacyIdentityResult =
  | {
      ok: true;
      userId: string;
      verifiedAt: Date;
      verificationMethod: "password" | "phone_otp";
    }
  | { ok: false; status: number; message: string };

export function trustedPrivacyOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return (
      parsed.origin === new URL(request.url).origin ||
      trustedAuthOrigins.includes(parsed.origin)
    );
  } catch {
    return false;
  }
}

export async function verifyPrivacyIdentity(
  request: Request,
  password?: string,
): Promise<PrivacyIdentityResult> {
  const session = await getCustomerIdentity({ headers: request.headers });
  if (!session)
    return { ok: false, status: 401, message: "Sign in again to continue." };

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      phoneNumber: true,
      phoneNumberVerified: true,
      accounts: {
        where: { providerId: "credential", password: { not: null } },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!user)
    return { ok: false, status: 401, message: "Sign in again to continue." };

  let verificationMethod: "password" | "phone_otp";
  if (user.accounts.length) {
    if (typeof password !== "string" || !password || password.length > 128)
      return {
        ok: false,
        status: 400,
        message: "Re-enter your current password to verify your identity.",
      };
    try {
      await auth.api.verifyPassword({
        headers: request.headers,
        body: { password },
      });
      verificationMethod = "password";
    } catch (error) {
      if (error instanceof APIError)
        return {
          ok: false,
          status: 403,
          message: "Password verification failed.",
        };
      throw error;
    }
  } else {
    const age = Date.now() - session.session.createdAt.getTime();
    if (
      !user.phoneNumber ||
      !user.phoneNumberVerified ||
      age < 0 ||
      age > recentSessionWindowMs
    )
      return {
        ok: false,
        status: 403,
        message:
          "Sign in again with a fresh code sent to your verified phone, then retry within five minutes.",
      };
    verificationMethod = "phone_otp";
  }

  return {
    ok: true,
    userId: user.id,
    verifiedAt: new Date(),
    verificationMethod,
  };
}
