export const appBasePath = "/projects/gstledger";

export function appPath(path = "/") {
  return appBasePath + (path === "/" ? "" : path);
}

export const authBasePath = appPath("/api/auth");

