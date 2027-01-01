import { appBasePath, authBasePath } from "../../../../lib/app-path";
import { auth } from "../../../../lib/auth";
import { trustedAuthOrigins } from "../../../../lib/auth-origins";
import {
  analyticsConsentHeader,
  authIntentHeader,
  privacyAcknowledgedHeader,
  privacyVersionHeader,
  termsAcceptedHeader,
  termsVersionHeader,
} from "../../../../lib/legal";

async function handleAuth(request: Request) {
  const url = new URL(request.url);
  let authRequest = request;
  // Next can strip its base path before handing the request to this route.
  if (url.pathname.startsWith("/api/auth/")) {
    url.pathname = appBasePath + url.pathname;
    authRequest = new Request(url, request);
  }
  if (!url.pathname.startsWith(authBasePath + "/"))
    return new Response(null, { status: 404 });
  const authResponse = await auth.handler(authRequest);
  const response = new Response(authResponse.body, authResponse);
  response.headers.append("Vary", "Origin");
  const origin = request.headers.get("Origin");
  if (origin && trustedAuthOrigins.includes(origin)) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Access-Control-Allow-Credentials", "true");
  }
  return response;
}

export function OPTIONS(request: Request) {
  const origin = request.headers.get("Origin");
  if (!origin || !trustedAuthOrigins.includes(origin)) {
    return new Response(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": [
        "Content-Type",
        authIntentHeader,
        termsVersionHeader,
        privacyVersionHeader,
        termsAcceptedHeader,
        privacyAcknowledgedHeader,
        analyticsConsentHeader,
      ].join(", "),
      Vary: "Origin",
    },
  });
}

export { handleAuth as GET, handleAuth as POST };
