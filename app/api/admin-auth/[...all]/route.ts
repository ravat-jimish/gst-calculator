import {
  adminAuthBasePath,
  adminAuthConfigured,
  getAdminAuth,
} from "@/features/admin/auth";
import { appBasePath } from "@/lib/app-path";

// Only the credential sign-in and authenticator lifecycle are exposed publicly.
// Administrator creation is performed by the privileged server-side provisioning flow.
const allowed = new Map([
  ["/sign-in/email", "POST"],
  ["/sign-out", "POST"],
  ["/get-session", "GET"],
  ["/two-factor/enable", "POST"],
  ["/two-factor/verify-totp", "POST"],
  ["/two-factor/verify-backup-code", "POST"],
  ["/request-password-reset", "POST"],
  ["/reset-password", "POST"],
]);

async function handle(request: Request) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/admin-auth/"))
    url.pathname = appBasePath + url.pathname;
  if (!url.pathname.startsWith(adminAuthBasePath + "/"))
    return new Response(null, { status: 404 });
  const endpoint = url.pathname.slice(adminAuthBasePath.length);
  const resetCallback =
    request.method === "GET" &&
    /^\/reset-password\/[A-Za-z0-9_-]+$/.test(endpoint);
  if (!resetCallback && allowed.get(endpoint) !== request.method)
    return new Response(null, { status: 404 });
  if (!adminAuthConfigured())
    return Response.json(
      { message: "Administrator authentication is not configured." },
      { status: 503 },
    );
  const response = await getAdminAuth().handler(new Request(url, request));
  const result = new Response(response.body, response);
  result.headers.set("Cache-Control", "no-store");
  return result;
}

export { handle as GET, handle as POST };
