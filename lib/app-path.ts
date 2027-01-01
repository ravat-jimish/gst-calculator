// export const appBasePath = "/projects/gstledger";

// export function appPath(path = "/") {
//   return appBasePath + (path === "/" ? "" : path);
// }

// export const authBasePath = appPath("/api/auth");

const configuredPath =
  process.env.NEXT_PUBLIC_APP_BASE_PATH ?? "/projects/gstledger";

if (configuredPath !== "/" && configuredPath !== "/projects/gstledger") {
  throw new Error(
    "NEXT_PUBLIC_APP_BASE_PATH must be / or /projects/gstledger.",
  );
}

export const appBasePath = configuredPath === "/" ? "" : configuredPath;

export function appPath(path = "/") {
  return path === "/" ? appBasePath || "/" : appBasePath + path;
}

export const authBasePath = appPath("/api/auth");
