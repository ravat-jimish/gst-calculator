"use client";

import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";
import { appPath } from "../../lib/app-path";

export const adminAuthClient = createAuthClient({
  basePath: appPath("/api/admin-auth"),
  plugins: [twoFactorClient()],
});
