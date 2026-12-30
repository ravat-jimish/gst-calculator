import { emailOTPClient, phoneNumberClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { authBasePath } from "./app-path";

export const authClient = createAuthClient({
  basePath: authBasePath,
  plugins: [phoneNumberClient(), emailOTPClient()],
});
