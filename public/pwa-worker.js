const workspacePath = new URL(self.registration.scope).pathname.replace(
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

  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ArthDesk is offline</title><main><h1>ArthDesk is offline</h1><p>Connect to the internet, then reload to open your workspace.</p></main></html>',
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
