import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { admin, twoFactor } from "better-auth/plugins";
import { defaultRoles } from "better-auth/plugins/admin/access";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { db } from "../../lib/db";
import { queueEmail } from "../../lib/auth-email";
import { appPath } from "../../lib/app-path";

export const adminAuthBasePath = appPath("/api/admin-auth");

export function adminAuthConfigured() {
  const secret = process.env.ADMIN_AUTH_SECRET;
  return Boolean(
    secret && secret.length >= 32 && secret !== process.env.BETTER_AUTH_SECRET,
  );
}

function createAdminAuth() {
  if (!adminAuthConfigured())
    throw new Error(
      "Configure an independent ADMIN_AUTH_SECRET of at least 32 characters.",
    );
  return betterAuth({
    appName: "LekhaVahi Admin",
    basePath: adminAuthBasePath,
    baseURL: process.env.BETTER_AUTH_URL
      ? new URL(process.env.BETTER_AUTH_URL).origin
      : undefined,
    secret: process.env.ADMIN_AUTH_SECRET!,
    database: prismaAdapter(db, { provider: "postgresql", transaction: true }),
    advanced: { cookiePrefix: "lekhavahi-admin" },
    user: { modelName: "AdminUser" },
    account: { modelName: "AdminAccount" },
    verification: { modelName: "AdminVerification" },
    session: {
      modelName: "AdminSession",
      expiresIn: 8 * 60 * 60,
      disableSessionRefresh: true,
      additionalFields: {
        mfaVerified: { type: "boolean", defaultValue: false, input: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
      resetPasswordTokenExpiresIn: 1800,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) =>
        queueEmail("auth", "adminReset", user.email, url),
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      storage: "database",
      modelName: "AdminRateLimit",
    },
    databaseHooks: {
      session: {
        create: {
          before: async (_session, ctx) => ({
            data: {
              mfaVerified:
                ctx?.path === "/two-factor/verify-totp" ||
                ctx?.path === "/two-factor/verify-backup-code",
            },
          }),
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (
          ctx.path.startsWith("/two-factor/") &&
          ctx.body?.trustDevice === true
        ) {
          throw new APIError("BAD_REQUEST", {
            message: "Verify your authenticator at each administrator sign-in.",
          });
        }
      }),
    },
    plugins: [
      admin({
        roles: {
          ...defaultRoles,
          administrator: defaultRoles.user,
          support: defaultRoles.user,
          finance: defaultRoles.user,
        },
        adminRoles: ["admin"],
      }),
      twoFactor({
        issuer: "LekhaVahi Admin",
        twoFactorTable: "AdminTwoFactor",
      }),
    ],
  });
}

let instance: ReturnType<typeof createAdminAuth> | undefined;
export function getAdminAuth() {
  return (instance ??= createAdminAuth());
}
