import { brandName, releaseVersionHeader } from "@/lib/brand";
import { appBasePath } from "@/lib/app-path";
import packageInfo from "@/package.json";

// The release is embedded so the browser can detect a new worker script.
const worker =
  "const version = " +
  JSON.stringify(packageInfo.version) +
  ";\nconst brandName = " +
  JSON.stringify(brandName) +
  ";\nconst releaseVersionHeader = " +
  JSON.stringify(releaseVersionHeader) +
  ";\n" +
  String.raw`const workspacePath = new URL(self.registration.scope).pathname.replace(
  /\/$/,
  "",
);

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || event.request.mode !== "navigate")
    return;
  const url = new URL(event.request.url);
  const inWorkspace =
    url.pathname === workspacePath ||
    url.pathname.startsWith(workspacePath + "/");
  const apiPath = workspacePath + "/api";
  if (
    url.origin !== self.location.origin ||
    !inWorkspace ||
    url.pathname === apiPath ||
    url.pathname.startsWith(apiPath + "/")
  )
    return;

  const isLaunch = url.pathname === workspacePath;
  const response = fetch(event.request, isLaunch ? { cache: "no-store" } : undefined).catch(
      () =>
        new Response(
          '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + brandName + ' is offline</title><main><h1>' + brandName + ' is offline</h1><p>Connect to the internet, then reload to open your workspace.</p></main></html>',
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
  );
  event.respondWith(response);

  if (isLaunch) {
    event.waitUntil(response.then((page) => {
      const deployedVersion = page.headers.get(releaseVersionHeader);
      if (page.ok && deployedVersion && deployedVersion !== version) {
        return self.registration.update().catch(() => {});
      }
    }));
  }
});
`;

export function GET() {
  return new Response(worker, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "Service-Worker-Allowed": appBasePath,
    },
  });
}
