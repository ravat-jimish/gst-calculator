import { appBasePath, authBasePath } from "../../../../lib/app-path";
import { auth } from "../../../../lib/auth";

function handleAuth(request: Request) {
  const url = new URL(request.url);
  // Next can strip its base path before handing the request to this route.
  if (url.pathname.startsWith("/api/auth/")) {
    url.pathname = appBasePath + url.pathname;
    return auth.handler(new Request(url, request));
  }
  if (url.pathname.startsWith(authBasePath + "/")) return auth.handler(request);
  return new Response(null, { status: 404 });
}

export { handleAuth as GET, handleAuth as POST };
