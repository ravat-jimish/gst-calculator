import { brandName } from "./brand";
import { randomUUID } from "node:crypto";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { betterAuth } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
} from "better-auth/api";
import { emailOTP, phoneNumber } from "better-auth/plugins";
import { queueEmail } from "./auth-email";
import { trustedAuthOrigins } from "./auth-origins";
import { authBasePath } from "./app-path";
import { db } from "./db";
import {
  analyticsConsentHeader,
  authIntentHeader,
  privacyAcknowledgedHeader,
  privacyVersionHeader,
  termsAcceptedHeader,
  termsVersionHeader,
} from "./legal";
import { activeConsentVersions } from "@/features/legal/consent";
import { analyticsConsentExpiry } from "./analytics-consent";
import { sendPhoneCode, verifyPhoneCode } from "./minimoth";
import { phoneOnlyEmailSuffix } from "./phone";

async function recordPolicyAcknowledgements(
  userId: string,
  method: "email_signup" | "email_signin" | "phone_otp",
  headers: Headers,
) {
  const termsVersion = headers.get(termsVersionHeader);
  const privacyVersion = headers.get(privacyVersionHeader);
  if (!termsVersion) return;
  const data = [
    { userId, policyKey: "terms", version: termsVersion, method },
    ...(headers.get(privacyAcknowledgedHeader) === "true" && privacyVersion
      ? [{ userId, policyKey: "privacy", version: privacyVersion, method }]
      : []),
  ];
  await db.policyAcknowledgement.createMany({
    data,
    skipDuplicates: true,
  });
}

async function recordSignupAnalyticsConsent(userId: string, headers: Headers) {
  const decidedAt = new Date();
  const enabled = headers.get(analyticsConsentHeader) === "true";
  const expiresAt = analyticsConsentExpiry(decidedAt);
  await db.analyticsConsent.upsert({
    where: { userId },
    create: { userId, enabled, decidedAt, expiresAt },
    update: { enabled, decidedAt, expiresAt },
  });
}

export const auth = betterAuth({
  appName: brandName,
  basePath: authBasePath,
  baseURL: process.env.BETTER_AUTH_URL
    ? new URL(process.env.BETTER_AUTH_URL).origin
    : undefined,
  trustedOrigins: trustedAuthOrigins,
  database: prismaAdapter(db, { provider: "postgresql" }),
  databaseHooks: {
    user: {
      create: {
        after: async (user, ctx) => {
          if (!ctx?.request) return;
          const headers = ctx.request.headers;
          if (ctx.path === "/sign-up/email") {
            await recordPolicyAcknowledgements(
              user.id,
              "email_signup",
              headers,
            );
            await recordSignupAnalyticsConsent(user.id, headers);
          }
          if (
            ctx.path === "/phone-number/verify" &&
            ctx.body?.updatePhoneNumber !== true
          ) {
            await recordPolicyAcknowledgements(user.id, "phone_otp", headers);
            await recordSignupAnalyticsConsent(user.id, headers);
          }
        },
      },
    },
    session: {
      create: {
        before: async (session, ctx) => {
          const account = await db.user.findUnique({
            where: { id: session.userId },
            select: { suspendedAt: true },
          });
          if (account?.suspendedAt)
            throw new APIError("FORBIDDEN", {
              message: "This account is suspended. Contact LekhaVahi support.",
            });
          const requestHeaders = ctx?.request?.headers;
          if (!requestHeaders) return;
          if (ctx.path === "/sign-in/email")
            await recordPolicyAcknowledgements(
              session.userId,
              "email_signin",
              requestHeaders,
            );
          if (
            ctx.path === "/phone-number/verify" &&
            ctx.body?.updatePhoneNumber !== true
          ) {
            await recordPolicyAcknowledgements(
              session.userId,
              "phone_otp",
              requestHeaders,
            );
          }
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: true,
    resetPasswordTokenExpiresIn: 1800,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      if (user.emailVerified && !user.email.endsWith(phoneOnlyEmailSuffix))
        queueEmail("auth", "reset", user.email, url);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    expiresIn: 1800,
    sendVerificationEmail: async ({ user, url }) => {
      if (!user.email.endsWith(phoneOnlyEmailSuffix))
        queueEmail("auth", "verify", user.email, url);
    },
    afterEmailVerification: async (user) => {
      await db.verification.deleteMany({
        where: {
          value: user.id,
          identifier: { startsWith: "reset-password:" },
        },
      });
    },
  },
  user: {
    additionalFields: {
      suspendedAt: { type: "date", required: false, input: false },
      onboardingStep: { type: "string", required: false, input: false },
    },
    changeEmail: {
      enabled: true,
      sendChangeEmailConfirmation: async ({ user, newEmail, url }) =>
        queueEmail("auth", "approveChange", user.email, url, newEmail),
    },
  },
  disabledPaths: [
    "/sign-in/phone-number",
    "/phone-number/request-password-reset",
    "/phone-number/reset-password",
    "/sign-in/email-otp",
    "/email-otp/send-verification-otp",
    "/email-otp/check-verification-otp",
    "/email-otp/verify-email",
    "/email-otp/request-password-reset",
    "/email-otp/reset-password",
    "/forget-password/email-otp",
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const addingEmail =
        ctx.path === "/email-otp/request-email-change" ||
        ctx.path === "/email-otp/change-email";
      const changingEmail = ctx.path === "/change-email";
      const linkingPhone =
        ctx.path === "/phone-number/verify" &&
        ctx.body?.updatePhoneNumber === true;
      const enteringAccount =
        ctx.path === "/sign-up/email" ||
        ctx.path === "/sign-in/email" ||
        (ctx.path === "/phone-number/verify" && !linkingPhone);
      if (enteringAccount) {
        const requestHeaders = ctx.request?.headers;
        if (!requestHeaders) {
          throw new APIError("BAD_REQUEST", {
            message:
              "Accept the current Terms and acknowledge the current Privacy Policy to continue.",
          });
        }
        const supplied = {
          terms: requestHeaders.get(termsVersionHeader) ?? "",
          privacy: requestHeaders.get(privacyVersionHeader) ?? "",
        };
        const active = await activeConsentVersions();
        const intent = requestHeaders.get(authIntentHeader);
        const signupIntent = intent === "signup";
        const expectedIntent =
          ctx.path === "/sign-up/email"
            ? "signup"
            : ctx.path === "/sign-in/email"
              ? "signin"
              : undefined;
        if (
          !["signup", "signin"].includes(intent ?? "") ||
          (expectedIntent && intent !== expectedIntent) ||
          requestHeaders.get(termsAcceptedHeader) !== "true" ||
          supplied.terms !== active.terms ||
          (requestHeaders.get(privacyAcknowledgedHeader) === "true" &&
            supplied.privacy !== active.privacy) ||
          (signupIntent &&
            requestHeaders.get(privacyAcknowledgedHeader) !== "true")
        ) {
          throw new APIError("BAD_REQUEST", {
            message:
              "Accept the current Terms and acknowledge the current Privacy Policy to continue.",
          });
        }
        const analyticsChoice = requestHeaders.get(analyticsConsentHeader);
        if (analyticsChoice && !["true", "false"].includes(analyticsChoice)) {
          throw new APIError("BAD_REQUEST", {
            message: "The analytics consent choice is invalid.",
          });
        }
      }
      const candidate =
        ctx.path === "/sign-up/email" ? ctx.body?.email : ctx.body?.newEmail;
      if (
        (ctx.path === "/sign-up/email" || addingEmail || changingEmail) &&
        typeof candidate === "string" &&
        candidate.trim().toLowerCase().endsWith(phoneOnlyEmailSuffix)
      ) {
        throw new APIError("BAD_REQUEST", {
          message: "Enter an email address you can access.",
        });
      }
      if (addingEmail || changingEmail || linkingPhone) {
        const session = await getAuthoritativeSessionFromCtx(ctx);
        if (!session)
          throw new APIError("UNAUTHORIZED", {
            message: "Sign in to manage security settings.",
          });
        const user = await db.user.findUnique({
          where: { id: session.user.id },
          select: {
            email: true,
            emailVerified: true,
            phoneNumberVerified: true,
          },
        });
        if (
          addingEmail &&
          (!user?.phoneNumberVerified ||
            !user.email.endsWith(phoneOnlyEmailSuffix))
        ) {
          throw new APIError("FORBIDDEN", {
            message: "Adding an email requires a verified phone-only account.",
          });
        }
        if ((changingEmail || linkingPhone) && !user?.emailVerified) {
          throw new APIError("FORBIDDEN", {
            message: "Verify your current email before continuing.",
          });
        }
      }
    }),
  },
  plugins: [
    phoneNumber({
      expiresIn: 600,
      phoneNumberValidator: (value) => /^\+91[6-9]\d{9}$/.test(value),
      sendOTP: ({ phoneNumber: phone }, ctx) =>
        sendPhoneCode(phone, ctx?.request),
      verifyOTP: ({ phoneNumber: phone, code }, ctx) =>
        verifyPhoneCode(phone, code, ctx?.request),
      requireVerification: true,
      signUpOnVerification: {
        getTempEmail: () => randomUUID() + phoneOnlyEmailSuffix,
        getTempName: () => `${brandName} user`,
      },
    }),
    emailOTP({
      expiresIn: 600,
      allowedAttempts: 5,
      storeOTP: "hashed",
      changeEmail: { enabled: true },
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (type === "change-email") queueEmail("auth", "linkCode", email, otp);
      },
    }),
  ],
});
